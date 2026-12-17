import { webcrypto } from 'crypto';
import { TextEncoder as NodeTextEncoder } from 'util';
import { types as sdkTypes } from './sdkLoader';
import {
  AUCTION_PHASE_ENDED,
  AUCTION_PHASE_LIVE,
  AUCTION_PHASE_UNSET,
  AUCTION_PHASE_UPCOMING,
  formatAuctionDuration,
  getAuction,
  isAuctionListing,
  listingBidderKey,
  splitDuration,
  bidStep,
} from './auction';

const { Money } = sdkTypes;

const STARTS = 1000000;
const ENDS = 2000000;

const listing = ({ bids, metadata, ...publicData } = {}) => ({
  attributes: {
    price: new Money(1000, 'AUD'),
    publicData: {
      transactionProcessAlias: 'cardvibe-auction/release-1',
      auctionStartsAt: STARTS,
      auctionEndsAt: ENDS,
      ...publicData,
    },
    metadata: metadata || (bids ? { auctionBids: bids, auctionEndsAt: ENDS } : {}),
  },
});

describe('auction util', () => {
  it('recognises auction listings', () => {
    expect(isAuctionListing(listing())).toBe(true);
    expect(
      isAuctionListing(listing({ transactionProcessAlias: 'default-purchase/release-1' }))
    ).toBe(false);
  });

  it('tells the phase of the auction', () => {
    expect(getAuction(listing(), (STARTS - 1) * 1000).phase).toBe(AUCTION_PHASE_UPCOMING);
    expect(getAuction(listing(), STARTS * 1000).phase).toBe(AUCTION_PHASE_LIVE);
    expect(getAuction(listing(), ENDS * 1000).phase).toBe(AUCTION_PHASE_ENDED);
    expect(getAuction(listing({ auctionEndsAt: undefined })).phase).toBe(AUCTION_PHASE_UNSET);
  });

  it('starts at the starting price, then asks for the next step above the highest bid', () => {
    expect(getAuction(listing(), STARTS * 1000)).toMatchObject({
      bidCount: 0,
      highestBid: null,
      minimumBid: 1000,
    });
    const withBids = listing({
      bids: [
        { amount: 1000, at: STARTS + 1, bidder: 'a' },
        { amount: 1750, at: STARTS + 2, bidder: 'b' },
      ],
    });
    expect(getAuction(withBids, STARTS * 1000)).toMatchObject({
      bidCount: 2,
      highestBid: 1750,
      minimumBid: 1850,
    });
  });

  it('steps A$1 below A$50, A$2 from A$50 to A$99.99 and A$5 from A$100', () => {
    expect(bidStep(4999)).toBe(100);
    expect(bidStep(5000)).toBe(200);
    expect(bidStep(9999)).toBe(200);
    expect(bidStep(10000)).toBe(500);
  });

  it('reads the summary that listing cards load', () => {
    const card = listing({
      metadata: { auctionBidCount: 3, auctionHighestBid: 4000, auctionEndsAt: ENDS },
    });
    expect(getAuction(card, STARTS * 1000)).toMatchObject({ bidCount: 3, highestBid: 4000 });
  });

  it('ignores the bids of an earlier run of the auction', () => {
    const relisted = listing({
      metadata: {
        auctionBids: [{ amount: 5000, at: 1, bidder: 'a' }],
        auctionBidCount: 1,
        auctionHighestBid: 5000,
        auctionEndsAt: ENDS - 100,
      },
    });
    expect(getAuction(relisted, STARTS * 1000)).toMatchObject({
      bids: [],
      bidCount: 0,
      minimumBid: 1000,
    });
  });

  it('splits durations', () => {
    expect(splitDuration((2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000)).toEqual({
      days: 2,
      hours: 3,
      minutes: 4,
      seconds: 5,
    });
    expect(splitDuration(-5000)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });

  it('formats time left with seconds on the listing page and whole minutes on cards', () => {
    const intl = { formatMessage: ({ id }, values) => `${id} ${JSON.stringify(values || {})}` };
    const tenMinutes = (10 * 60 + 13) * 1000;
    expect(formatAuctionDuration(intl, tenMinutes)).toBe(
      'Auction.durationMinutes {"minutes":10,"seconds":13}'
    );
    expect(formatAuctionDuration(intl, tenMinutes, { showSeconds: false })).toBe(
      'Auction.durationMinutesOnly {"minutes":10}'
    );
    expect(formatAuctionDuration(intl, 40 * 1000, { showSeconds: false })).toBe(
      'Auction.durationUnderMinute {}'
    );
    expect(formatAuctionDuration(intl, (3600 + 120) * 1000, { showSeconds: false })).toBe(
      'Auction.durationHours {"hours":1,"minutes":2}'
    );
  });

  it('makes the same bidder key as the server (server/services/auction/bidderKey.test.js)', async () => {
    const hadTextEncoder = typeof global.TextEncoder !== 'undefined';
    if (!hadTextEncoder) {
      global.TextEncoder = NodeTextEncoder;
    }
    await expect(listingBidderKey('member-key', 'listing-id', webcrypto.subtle)).resolves.toBe(
      '31a2acdee7284955'
    );
    await expect(listingBidderKey(null, 'listing-id', webcrypto.subtle)).resolves.toBeNull();
    if (!hadTextEncoder) {
      delete global.TextEncoder;
    }
  });
});
