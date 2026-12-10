jest.mock('../sharetribe');
jest.mock('../../log');
jest.mock('./settle');

const sharetribe = require('../sharetribe');
const { settleAuction } = require('./settle');
const { scheduleAuctionEnd, sweepEndingAuctions } = require('./jobs');

const listing = (id, endsAt) => ({
  id: { uuid: id },
  attributes: { publicData: { auctionEndsAt: endsAt } },
});

describe('auction end job', () => {
  const NOW_MS = Date.UTC(2026, 11, 10, 12, 0, 0);
  const NOW = NOW_MS / 1000;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(NOW_MS);
    settleAuction.mockResolvedValue({ status: 'settled' });
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('looks for published auctions ending within 65 minutes', async () => {
    sharetribe.queryListings.mockResolvedValue({ data: [], meta: { totalPages: 1 } });

    await sweepEndingAuctions();

    expect(sharetribe.queryListings).toHaveBeenCalledWith({
      states: 'published',
      pub_listingType: 'auction',
      pub_auctionEndsAt: `,${NOW + 65 * 60}`,
      page: 1,
      perPage: 100,
    });
  });

  it('ends each auction at its end time, and an ended one right away', async () => {
    sharetribe.queryListings
      .mockResolvedValueOnce({ data: [listing('ended', NOW - 600)], meta: { totalPages: 2 } })
      .mockResolvedValueOnce({ data: [listing('soon', NOW + 1800)], meta: { totalPages: 2 } });

    await sweepEndingAuctions();

    jest.advanceTimersByTime(2000);
    expect(settleAuction).toHaveBeenCalledWith('ended');
    expect(settleAuction).not.toHaveBeenCalledWith('soon');

    jest.advanceTimersByTime(1800 * 1000);
    expect(settleAuction).toHaveBeenCalledWith('soon');
  });

  it('leaves auctions beyond the window to the next sweep', () => {
    scheduleAuctionEnd('later', NOW + 3 * 3600);
    jest.advanceTimersByTime(3 * 3600 * 1000 + 5000);
    expect(settleAuction).not.toHaveBeenCalled();
  });

  it('keeps one timer per auction', () => {
    scheduleAuctionEnd('a', NOW + 60);
    scheduleAuctionEnd('a', NOW + 60);
    scheduleAuctionEnd('a', NOW + 120);
    jest.advanceTimersByTime(125 * 1000);
    expect(settleAuction).toHaveBeenCalledTimes(1);
  });
});
