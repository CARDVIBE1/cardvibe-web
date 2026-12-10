const crypto = require('crypto');

// Length of the key saved with each bid, in hex characters
const BIDDER_KEY_LENGTH = 16;

/**
 * The member's own auction key, made from their user id with a server secret, so a member can't
 * choose it. The server keeps a copy in the member's private data, so their browser can find
 * their own bids (see listingBidderKey).
 *
 * The secret is the Integration API client secret. Changing it changes every member's key:
 * members could then bid a second time on auctions running at that moment.
 *
 * @param {string} userId
 * @returns {string} 64 hex characters
 */
const memberAuctionKey = userId =>
  crypto
    .createHmac('sha256', process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_SECRET)
    .update(`cardvibe-auction-bidder:${userId}`)
    .digest('hex');

/**
 * The key saved with a member's bid on a listing. It is different on every listing, so a bid
 * shown on a listing can't be traced back to the member or linked to their bids elsewhere.
 * The browser makes the same key from the member key (src/util/auction.js).
 *
 * @param {string} memberKey memberAuctionKey of the bidder
 * @param {string} listingId
 * @returns {string} 16 hex characters
 */
const listingBidderKey = (memberKey, listingId) =>
  crypto
    .createHmac('sha256', memberKey)
    .update(listingId)
    .digest('hex')
    .slice(0, BIDDER_KEY_LENGTH);

module.exports = { memberAuctionKey, listingBidderKey };
