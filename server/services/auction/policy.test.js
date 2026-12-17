const {
  auctionMetadata,
  checkBid,
  currentBids,
  endAfterBid,
  isAuctionListing,
  minimumBidAmount,
  rankBids,
} = require('./policy');
const { auctionListing, SELLER_ID, STARTS_AT, ENDS_AT } = require('./testFixtures');

const DURING = STARTS_AT + 100;

const bid = (amount, bidder = `key-${amount}`) => ({ amount, at: STARTS_AT + 1, bidder });

const check = (overrides = {}) =>
  checkBid({
    listing: auctionListing(),
    authorId: SELLER_ID,
    bidderId: 'bidder-1',
    bidderKey: 'key-bidder-1',
    amount: 1000,
    now: DURING,
    ...overrides,
  });

const codeOf = fn => {
  try {
    fn();
  } catch (e) {
    return e.code;
  }
  return null;
};

describe('auction policy', () => {
  it('recognises auction listings by their process', () => {
    expect(isAuctionListing(auctionListing())).toBe(true);
    expect(
      isAuctionListing(
        auctionListing({ publicData: { transactionProcessAlias: 'default-purchase/release-1' } })
      )
    ).toBe(false);
    expect(isAuctionListing(null)).toBe(false);
  });

  it('takes the starting price as the first minimum, then the highest bid plus its step', () => {
    expect(minimumBidAmount(auctionListing({ priceAmount: 1250 }))).toBe(1250);
    expect(minimumBidAmount(auctionListing({ bids: [bid(1500), bid(2000)] }))).toBe(2100);
  });

  it('grows the step with the highest bid: A$1 below A$50, A$2 below A$100, then A$5', () => {
    const minimumAfter = amount => minimumBidAmount(auctionListing({ bids: [bid(amount)] }));
    expect(minimumAfter(4999)).toBe(5099);
    expect(minimumAfter(5000)).toBe(5200);
    expect(minimumAfter(9999)).toBe(10199);
    expect(minimumAfter(10000)).toBe(10500);
  });

  it('ignores bids saved for an earlier run of the auction', () => {
    const relisted = auctionListing({ bids: [bid(1500)], bidsEndAt: ENDS_AT - 5000 });
    expect(currentBids(relisted)).toEqual([]);
    expect(minimumBidAmount(relisted)).toBe(1000);
  });

  it('accepts a bid at the minimum', () => {
    expect(check({ amount: 1000 })).toEqual([]);
    const listing = auctionListing({ bids: [bid(1500)] });
    expect(check({ listing, amount: 2000 })).toEqual([bid(1500)]);
  });

  it('refuses bids that are too low, with the minimum and the auction as it is', () => {
    const listing = auctionListing({ bids: [bid(1500)] });
    let error;
    try {
      check({ listing, amount: 1599 });
    } catch (e) {
      error = e;
    }
    expect(error.code).toBe('auction-bid-too-low');
    expect(error.status).toBe(409);
    expect(error.details.minimumBid).toBe(1600);
    expect(error.details.auction).toMatchObject({ auctionBidCount: 1, auctionHighestBid: 1500 });
  });

  it('refuses a bid equal to the highest', () => {
    const listing = auctionListing({ bids: [bid(1500)] });
    expect(codeOf(() => check({ listing, amount: 1500 }))).toBe('auction-bid-too-low');
  });

  it('refuses bids before the start and from the end on', () => {
    expect(codeOf(() => check({ now: STARTS_AT - 1 }))).toBe('auction-not-started');
    expect(codeOf(() => check({ now: ENDS_AT }))).toBe('auction-ended');
  });

  it('lets a member bid again, but not against their own highest bid', () => {
    const leading = auctionListing({ bids: [bid(1500, 'key-bidder-1')] });
    expect(codeOf(() => check({ listing: leading, amount: 5000 }))).toBe('auction-already-highest');
    const outbid = auctionListing({ bids: [bid(1500, 'key-bidder-1'), bid(2000, 'key-other')] });
    expect(check({ listing: outbid, amount: 2100 })).toHaveLength(2);
  });

  it('moves the end to 2 minutes after a bid in the last 2 minutes', () => {
    expect(endAfterBid(1000, 850)).toBe(1000);
    expect(endAfterBid(1000, 880)).toBe(1000);
    expect(endAfterBid(1000, 900)).toBe(1020);
    expect(endAfterBid(1000, 999)).toBe(1119);
  });

  it("refuses the seller's own bid", () => {
    expect(codeOf(() => check({ bidderId: SELLER_ID }))).toBe('auction-own-listing');
  });

  it('refuses closed listings, other listings and odd amounts', () => {
    expect(codeOf(() => check({ listing: auctionListing({ state: 'closed' }) }))).toBe(
      'auction-not-found'
    );
    expect(codeOf(() => check({ listing: null }))).toBe('auction-not-found');
    expect(codeOf(() => check({ amount: 10.5 }))).toBe('auction-bad-request');
    expect(codeOf(() => check({ amount: -5 }))).toBe('auction-bad-request');
    expect(codeOf(() => check({ amount: 100000001 }))).toBe('auction-bad-request');
  });

  it('builds the metadata of an auction', () => {
    expect(auctionMetadata(auctionListing(), [bid(1500), bid(2500)])).toEqual({
      auctionEndsAt: ENDS_AT,
      auctionBids: [bid(1500), bid(2500)],
      auctionBidCount: 2,
      auctionHighestBid: 2500,
    });
    expect(auctionMetadata(auctionListing(), [bid(1500)], ENDS_AT + 60).auctionEndsAt).toBe(
      ENDS_AT + 60
    );
    expect(auctionMetadata(auctionListing(), [])).toMatchObject({
      auctionBidCount: 0,
      auctionHighestBid: null,
    });
  });

  it('ranks the highest bid first, then the earliest', () => {
    const ranked = rankBids([
      { id: 'a', amount: 2000, createdAt: 3 },
      { id: 'b', amount: 2500, createdAt: 2 },
      { id: 'c', amount: 2500, createdAt: 1 },
    ]);
    expect(ranked.map(b => b.id)).toEqual(['c', 'b', 'a']);
  });
});
