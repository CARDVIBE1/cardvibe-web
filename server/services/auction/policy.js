const { AUCTION_PROCESS_NAME, BID_INCREMENT_SUBUNITS, MAX_BID_SUBUNITS } = require('./config');
const { AuctionError } = require('./errors');

/**
 * Auction rules, without API calls.
 *
 * The auction lives on the listing:
 * - price: the starting price
 * - publicData.auctionStartsAt, publicData.auctionEndsAt: unix seconds, set by the seller
 * - metadata (written by the server on each bid, readable by everyone):
 *   - auctionBids: [{ amount, at, bidder }], oldest first. `amount` is in subunits, `at` in unix
 *     seconds, `bidder` an anonymous key that is different on every listing (see bidderKey.js)
 *   - auctionBidCount, auctionHighestBid: for listing cards, which don't load the whole list
 *   - auctionEndsAt: the end time of the auction these bids belong to
 */

const nowInSeconds = () => Math.floor(Date.now() / 1000);

/**
 * @param {Object} listing
 * @returns {boolean} true when the listing is on the auction process
 */
const isAuctionListing = listing => {
  const alias = listing?.attributes?.publicData?.transactionProcessAlias;
  return typeof alias === 'string' && alias.split('/')[0] === AUCTION_PROCESS_NAME;
};

/**
 * @param {Object} transaction
 * @returns {boolean} true when the transaction is a bid (any state)
 */
const isAuctionTransaction = transaction =>
  transaction?.attributes?.processName === AUCTION_PROCESS_NAME;

/**
 * @param {Object} listing
 * @returns {{ startsAt: number|undefined, endsAt: number|undefined }} unix seconds
 */
const auctionTimes = listing => {
  const { auctionStartsAt, auctionEndsAt } = listing?.attributes?.publicData || {};
  return { startsAt: auctionStartsAt, endsAt: auctionEndsAt };
};

/**
 * The bids of the auction that is set on the listing now, oldest first. Bids are saved with the
 * end time of their auction, so an auction the seller runs again (a new end time) starts with
 * none.
 *
 * @param {Object} listing
 * @returns {Array<Object>} [{ amount, at, bidder }]
 */
const currentBids = listing => {
  const { publicData = {}, metadata = {} } = listing?.attributes || {};
  const isSameAuction =
    Number.isInteger(publicData.auctionEndsAt) &&
    metadata.auctionEndsAt === publicData.auctionEndsAt;
  return isSameAuction && Array.isArray(metadata.auctionBids) ? metadata.auctionBids : [];
};

/**
 * @param {Array<Object>} bids
 * @returns {number|null} The highest amount, null when there are no bids
 */
const highestBidAmount = bids =>
  bids.reduce((highest, bid) => (bid.amount > highest ? bid.amount : highest), 0) || null;

/**
 * The lowest bid the auction takes now: the starting price, or the highest bid plus A$5.
 *
 * @param {Object} listing
 * @returns {number} subunits
 */
const minimumBidAmount = listing => {
  const highest = highestBidAmount(currentBids(listing));
  return highest ? highest + BID_INCREMENT_SUBUNITS : listing?.attributes?.price?.amount;
};

/**
 * The listing metadata of an auction with these bids.
 *
 * @param {Object} listing
 * @param {Array<Object>} bids oldest first
 * @returns {Object} { auctionEndsAt, auctionBids, auctionBidCount, auctionHighestBid }
 */
const auctionMetadata = (listing, bids) => ({
  auctionEndsAt: listing.attributes.publicData.auctionEndsAt,
  auctionBids: bids,
  auctionBidCount: bids.length,
  auctionHighestBid: highestBidAmount(bids),
});

/**
 * Checks a bid against the auction. Throws an AuctionError when the bid can't be placed; errors
 * about the auction's state carry the auction as it is now, so the browser can show it.
 *
 * @param {Object} params
 * @param {Object|null} params.listing Integration API listing
 * @param {string} params.authorId the seller
 * @param {string} params.bidderId
 * @param {string} params.bidderKey the bidder's key on this listing
 * @param {number} params.amount subunits
 * @param {number} params.now unix seconds
 * @param {boolean} params.sellerCanBePaid whether the seller has payout details (a Stripe account)
 * @returns {Array<Object>} The current bids
 */
const checkBid = ({ listing, authorId, bidderId, bidderKey, amount, now, sellerCanBePaid }) => {
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_BID_SUBUNITS) {
    throw new AuctionError('auction-bad-request', 400);
  }

  const { startsAt, endsAt } = auctionTimes(listing);
  const isOpenAuction =
    isAuctionListing(listing) &&
    listing.attributes.state === 'published' &&
    Number.isInteger(startsAt) &&
    Number.isInteger(endsAt);
  if (!isOpenAuction) {
    throw new AuctionError('auction-not-found', 404);
  }
  if (authorId === bidderId) {
    throw new AuctionError('auction-own-listing', 403);
  }

  const bids = currentBids(listing);
  const conflict = (code, details = {}) =>
    new AuctionError(code, 409, { ...details, auction: auctionMetadata(listing, bids) });

  if (now < startsAt) {
    throw conflict('auction-not-started');
  }
  if (now >= endsAt) {
    throw conflict('auction-ended');
  }
  // The winner pays the seller through Stripe, so bids wait for the seller's payout details
  if (!sellerCanBePaid) {
    throw conflict('auction-seller-payouts-missing');
  }
  if (bids.some(bid => bid.bidder === bidderKey)) {
    throw conflict('auction-already-bid');
  }
  const minimumBid = minimumBidAmount(listing);
  if (amount < minimumBid) {
    throw conflict('auction-bid-too-low', { minimumBid });
  }
  return bids;
};

/**
 * Orders bids for the end of the auction: the highest amount first, then the earliest.
 *
 * @param {Array<Object>} bids [{ id, amount, createdAt }]
 * @returns {Array<Object>} A new array, the winner first
 */
const rankBids = bids =>
  [...bids].sort(
    (a, b) =>
      b.amount - a.amount || a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );

module.exports = {
  nowInSeconds,
  isAuctionListing,
  isAuctionTransaction,
  auctionTimes,
  currentBids,
  highestBidAmount,
  minimumBidAmount,
  auctionMetadata,
  checkBid,
  rankBids,
};
