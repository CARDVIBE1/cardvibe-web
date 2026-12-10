/**
 * Auctions: a seller lists a card with a starting price and start and end times; members bid
 * once each, in steps of at least A$5; when the auction ends the highest bid wins and the winner
 * has 48 hours to pay. Each bid is a transaction on the cardvibe-auction process.
 */
const { AuctionError, apiError } = require('./errors');
const { placeBid } = require('./bids');
const { settleAuction } = require('./settle');
const { startAuctionJob } = require('./jobs');
const { auctionPaymentLineItems } = require('./lineItems');
const { isAuctionListing, isAuctionTransaction } = require('./policy');

/**
 * Bids only go through the bid endpoint (/api/auctions/bid), which checks them. This refuses an
 * auction listing in the template's generic transaction endpoints.
 *
 * @param {Object} listing
 * @throws {Error} 403 for an auction listing
 */
const assertNotAuctionListing = listing => {
  if (isAuctionListing(listing)) {
    throw apiError(403, 'Bids on auctions go through /api/auctions/bid.');
  }
};

module.exports = {
  AuctionError,
  placeBid,
  settleAuction,
  startAuctionJob,
  auctionPaymentLineItems,
  assertNotAuctionListing,
  isAuctionTransaction,
};
