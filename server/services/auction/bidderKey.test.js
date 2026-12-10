const { memberAuctionKey, listingBidderKey } = require('./bidderKey');

describe('auction bidder keys', () => {
  const secret = process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_SECRET;
  beforeAll(() => {
    process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_SECRET = 'test-secret';
  });
  afterAll(() => {
    process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_SECRET = secret;
  });

  it("makes each member's key from their user id", () => {
    const key = memberAuctionKey('user-1');
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(memberAuctionKey('user-1')).toBe(key);
    expect(memberAuctionKey('user-2')).not.toBe(key);
  });

  it('gives a member a different bidder key on every listing', () => {
    const memberKey = memberAuctionKey('user-1');
    const onA = listingBidderKey(memberKey, 'listing-a');
    expect(onA).toMatch(/^[0-9a-f]{16}$/);
    expect(listingBidderKey(memberKey, 'listing-a')).toBe(onA);
    expect(listingBidderKey(memberKey, 'listing-b')).not.toBe(onA);
  });

  it('matches the key the browser makes (src/util/auction.test.js uses the same values)', () => {
    // HMAC-SHA256 with the member key's text as the key and the listing id as the message
    expect(listingBidderKey('member-key', 'listing-id')).toBe('31a2acdee7284955');
  });
});
