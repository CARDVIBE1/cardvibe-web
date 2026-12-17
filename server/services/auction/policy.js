const {
  AUCTION_PROCESS_NAME,
  BID_STEPS,
  MAX_BID_SUBUNITS,
  SOFT_CLOSE_SECONDS,
} = require('./config');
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
 * How much a bid must beat the highest bid by: A$1 below A$50, A$2 from A$50 to A$99.99, A$5
 * from A$100.
 *
 * @param {number} highest subunits
 * @returns {number} subunits
 */
const bidStep = highest => BID_STEPS.find(([below]) => highest < below)[1];

/**
 * The lowest bid the auction takes now: the starting price, or the highest bid plus its step.
 * E.g. A$49.99 -> A$50.99, A$50 -> A$52, A$99.99 -> A$101.99, A$100 -> A$105.
 *
 * @param {Object} listing
 * @returns {number} subunits
 */
const minimumBidAmount = listing => {
  const highest = highestBidAmount(currentBids(listing));
  return highest ? highest + bidStep(highest) : listing?.attributes?.price?.amount;
};

/**
 * The bidder key of the highest bid (the earliest of equal ones), null when there are no bids.
 *
 * @param {Array<Object>} bids oldest first
 * @returns {string|null}
 */
const highestBidder = bids => {
  const highest = highestBidAmount(bids);
  const top = highest ? bids.find(bid => bid.amount === highest) : null;
  return top ? top.bidder : null;
};

/**
 * The auction's end after a bid at `now`: a bid in the last 2 minutes moves the end to 2 minutes
 * after the bid, so nobody wins by bidding in the final second.
 *
 * @param {number} endsAt unix seconds
 * @param {number} now unix seconds
 * @returns {number} unix seconds
 */
const endAfterBid = (endsAt, now) =>
  endsAt - now < SOFT_CLOSE_SECONDS ? now + SOFT_CLOSE_SECONDS : endsAt;

/**
 * The listing metadata of an auction with these bids.
 *
 * @param {Object} listing
 * @param {Array<Object>} bids oldest first
 * @param {number} [endsAt] the end time, when a bid moved it; the listing's otherwise
 * @returns {Object} { auctionEndsAt, auctionBids, auctionBidCount, auctionHighestBid }
 */
const auctionMetadata = (listing, bids, endsAt = listing.attributes.publicData.auctionEndsAt) => ({
  auctionEndsAt: endsAt,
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
 * @returns {Array<Object>} The current bids
 */
const checkBid = ({ listing, authorId, bidderId, bidderKey, amount, now }) => {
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
  // Members bid as often as they like, but not against their own highest bid
  if (highestBidder(bids) === bidderKey) {
    throw conflict('auction-already-highest');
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
  bidStep,
  minimumBidAmount,
  highestBidder,
  endAfterBid,
  auctionMetadata,
  checkBid,
  rankBids,
};
