jest.mock('../sharetribe');
jest.mock('../../log');
jest.mock('../../api-util/sdk');
jest.mock('./jobs');

const { types } = require('sharetribe-flex-sdk');
const sharetribe = require('../sharetribe');
const { getTrustedSdk } = require('../../api-util/sdk');
const { scheduleAuctionEnd } = require('./jobs');
const { memberAuctionKey, listingBidderKey } = require('./bidderKey');
const { placeBid } = require('./bids');
const { auctionListing, auctionSeller, LISTING_ID } = require('./testFixtures');

const { Money } = types;

const NOW = Math.floor(Date.now() / 1000);
const STARTED = NOW - 3600;
const ENDS = NOW + 3600;

const openAuction = () =>
  auctionListing({
    startsAt: STARTED,
    endsAt: ENDS,
    bids: [{ amount: 1500, at: STARTED + 10, bidder: 'someone-else' }],
  });

const currentUser = (privateData = {}) => ({
  id: { uuid: 'bidder-1' },
  attributes: { profile: { privateData } },
});

describe('placing a bid', () => {
  const secret = process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_SECRET;
  let initiate;

  beforeAll(() => {
    process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_SECRET = 'test-secret';
  });
  afterAll(() => {
    process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_SECRET = secret;
  });

  beforeEach(() => {
    jest.resetAllMocks();
    sharetribe.showListing.mockResolvedValue({ data: openAuction(), included: [auctionSeller()] });
    sharetribe.updateListing.mockResolvedValue({});
    sharetribe.updateUserPrivateData.mockResolvedValue({});
    initiate = jest.fn().mockResolvedValue({ data: { data: { id: { uuid: 'tx-1' } } } });
    getTrustedSdk.mockResolvedValue({ transactions: { initiate } });
  });

  const bid = (amount, user = currentUser()) =>
    placeBid({
      req: { tokenStore: 'store' },
      res: {},
      currentUser: user,
      listingId: LISTING_ID,
      amount,
    });

  it('starts the bid transaction and adds the bid to the listing', async () => {
    const result = await bid(2000);

    const bidderKey = listingBidderKey(memberAuctionKey('bidder-1'), LISTING_ID);
    expect(initiate).toHaveBeenCalledWith({
      processAlias: 'cardvibe-auction/release-1',
      transition: 'transition/place-bid',
      params: {
        listingId: expect.objectContaining({ uuid: LISTING_ID }),
        lineItems: [
          {
            code: 'line-item/item',
            unitPrice: new Money(2000, 'AUD'),
            quantity: 1,
            includeFor: ['customer', 'provider'],
          },
        ],
      },
    });
    expect(getTrustedSdk.mock.calls[0][2]).toBe('store');
    expect(result.transactionId).toBe('tx-1');
    expect(result.bidderKey).toBe(bidderKey);
    expect(result.auction).toMatchObject({
      auctionEndsAt: ENDS,
      auctionBidCount: 2,
      auctionHighestBid: 2000,
    });
    expect(result.auction.auctionBids[1]).toMatchObject({ amount: 2000, bidder: bidderKey });
    expect(sharetribe.updateListing).toHaveBeenCalledWith(LISTING_ID, {
      metadata: result.auction,
    });
    expect(scheduleAuctionEnd).toHaveBeenCalledWith(LISTING_ID, ENDS);
  });

  it("saves the member's key once, for their browser", async () => {
    await bid(2000);
    expect(sharetribe.updateUserPrivateData).toHaveBeenCalledWith('bidder-1', {
      auctionBidderKey: memberAuctionKey('bidder-1'),
    });

    sharetribe.updateUserPrivateData.mockClear();
    await bid(2500, currentUser({ auctionBidderKey: memberAuctionKey('bidder-1') }));
    expect(sharetribe.updateUserPrivateData).not.toHaveBeenCalled();
  });

  it('takes no bids while the seller has no payout details', async () => {
    sharetribe.showListing.mockResolvedValue({
      data: openAuction(),
      included: [auctionSeller({ stripeConnected: false })],
    });
    await expect(bid(2000)).rejects.toMatchObject({
      code: 'auction-seller-payouts-missing',
      status: 409,
    });
    expect(sharetribe.showListing).toHaveBeenCalledWith(LISTING_ID, {
      include: ['author'],
      'fields.user': ['stripeConnected'],
    });
    expect(initiate).not.toHaveBeenCalled();
    expect(sharetribe.updateListing).not.toHaveBeenCalled();
  });

  it('starts no transaction for a bid under the minimum', async () => {
    await expect(bid(1999)).rejects.toMatchObject({ code: 'auction-bid-too-low' });
    expect(initiate).not.toHaveBeenCalled();
    expect(sharetribe.updateListing).not.toHaveBeenCalled();
  });

  it('tells members without the right to transact', async () => {
    initiate.mockRejectedValue({ status: 403 });
    await expect(bid(2000)).rejects.toMatchObject({ code: 'auction-no-permission', status: 403 });
  });

  it('keeps the bid when the bid list could not be updated', async () => {
    sharetribe.updateListing.mockRejectedValue(new Error('timeout'));
    const result = await bid(2000);
    expect(result.transactionId).toBe('tx-1');
  });
});
