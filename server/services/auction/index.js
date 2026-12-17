/**
 * Auctions: a seller lists a card with a starting price and a start and end time; members bid as
 * often as they like, in steps that grow with the bid (A$1, A$2, A$5); a bid in the last 2
 * minutes extends the auction. When it ends the highest bid wins, and the winner and the seller
 * arrange payment and postage themselves, then confirm the deal and vouch (as in a deal). Each
 * bid is a transaction on the cardvibe-auction process.
 */
const { AuctionError, apiError } = require('./errors');
const { placeBid } = require('./bids');
const { settleAuction } = require('./settle');
const { startAuctionJob } = require('./jobs');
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
  assertNotAuctionListing,
  isAuctionTransaction,
};
