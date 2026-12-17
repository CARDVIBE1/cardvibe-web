jest.mock('../sharetribe');
jest.mock('../../log');

const sharetribe = require('../sharetribe');
const { settleAuction } = require('./settle');
const { auctionListing, bidTransaction, LISTING_ID } = require('./testFixtures');

const PAST = Math.floor(Date.now() / 1000) - 60;
const FUTURE = Math.floor(Date.now() / 1000) + 3600;

const transitionsMade = () =>
  sharetribe.transitionTransaction.mock.calls.map(([{ transactionId, transition }]) => [
    transactionId,
    transition,
  ]);

describe('ending an auction', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    sharetribe.showListing.mockResolvedValue({
      data: auctionListing({ startsAt: PAST - 3600, endsAt: PAST }),
    });
    sharetribe.queryTransactions.mockResolvedValue({
      data: [
        bidTransaction('bid-low', 1500, '2026-12-10T01:00:00Z'),
        bidTransaction('bid-high', 2500, '2026-12-10T02:00:00Z'),
        bidTransaction('bid-mid', 2000, '2026-12-10T03:00:00Z'),
      ],
      meta: { totalPages: 1 },
    });
    sharetribe.transitionTransaction.mockResolvedValue({});
    sharetribe.closeListing.mockResolvedValue({});
  });

  it('declines the lower bids, then accepts the highest and closes the listing', async () => {
    const result = await settleAuction(LISTING_ID);

    expect(result).toEqual({ status: 'settled', winnerId: 'bid-high', declined: 2 });
    expect(transitionsMade()).toEqual([
      ['bid-mid', 'transition/decline-bid'],
      ['bid-low', 'transition/decline-bid'],
      ['bid-high', 'transition/accept-bid'],
    ]);
    expect(sharetribe.queryTransactions).toHaveBeenCalledWith(
      expect.objectContaining({
        listingId: LISTING_ID,
        processNames: 'cardvibe-auction',
        lastTransitions: 'transition/place-bid',
      })
    );
    expect(sharetribe.closeListing).toHaveBeenCalledWith(LISTING_ID);
  });

  it("sets the winner's own earlier bids aside instead of declining them", async () => {
    sharetribe.queryTransactions.mockResolvedValue({
      data: [
        bidTransaction('bid-low', 1500, '2026-12-10T01:00:00Z', 'member-a'),
        bidTransaction('bid-mid', 2000, '2026-12-10T02:00:00Z', 'member-b'),
        bidTransaction('bid-high', 2500, '2026-12-10T03:00:00Z', 'member-a'),
      ],
      meta: { totalPages: 1 },
    });
    await settleAuction(LISTING_ID);
    expect(transitionsMade()).toEqual([
      ['bid-mid', 'transition/decline-bid'],
      ['bid-low', 'transition/supersede-bid'],
      ['bid-high', 'transition/accept-bid'],
    ]);
  });

  it('closes an auction without bids', async () => {
    sharetribe.queryTransactions.mockResolvedValue({ data: [], meta: { totalPages: 1 } });

    const result = await settleAuction(LISTING_ID);

    expect(result).toEqual({ status: 'settled', winnerId: null, declined: 0 });
    expect(sharetribe.transitionTransaction).not.toHaveBeenCalled();
    expect(sharetribe.closeListing).toHaveBeenCalled();
  });

  it('accepts no winner while a lower bid is still open', async () => {
    sharetribe.transitionTransaction.mockImplementation(({ transactionId }) =>
      transactionId === 'bid-low' ? Promise.reject(new Error('timeout')) : Promise.resolve({})
    );

    await expect(settleAuction(LISTING_ID)).rejects.toThrow('could not be declined');
    expect(transitionsMade()).not.toContainEqual(['bid-high', 'transition/accept-bid']);
    expect(sharetribe.closeListing).not.toHaveBeenCalled();
  });

  it('leaves auctions that have not ended, or are closed', async () => {
    sharetribe.showListing.mockResolvedValue({
      data: auctionListing({ startsAt: PAST, endsAt: FUTURE }),
    });
    expect(await settleAuction(LISTING_ID)).toEqual({ status: 'not-ended', endsAt: FUTURE });

    sharetribe.showListing.mockResolvedValue({
      data: auctionListing({ state: 'closed', startsAt: PAST - 3600, endsAt: PAST }),
    });
    expect(await settleAuction(LISTING_ID)).toEqual({ status: 'skipped' });

    expect(sharetribe.queryTransactions).not.toHaveBeenCalled();
    expect(sharetribe.closeListing).not.toHaveBeenCalled();
  });

  it('reads every page of bids', async () => {
    sharetribe.queryTransactions
      .mockResolvedValueOnce({
        data: [bidTransaction('bid-1', 1500, '2026-12-10T01:00:00Z')],
        meta: { totalPages: 2 },
      })
      .mockResolvedValueOnce({
        data: [bidTransaction('bid-2', 3000, '2026-12-10T02:00:00Z')],
        meta: { totalPages: 2 },
      });

    const result = await settleAuction(LISTING_ID);

    expect(sharetribe.queryTransactions).toHaveBeenCalledTimes(2);
    expect(result.winnerId).toBe('bid-2');
  });
});
