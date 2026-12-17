import { isAuctionProcessAlias } from '../transactions/transaction';

/**
 * Auctions in the browser. The server checks every bid with the same rules
 * (server/services/auction/config.js and policy.js).
 *
 * The auction lives on the listing:
 * - price: the starting price
 * - publicData.auctionStartsAt, publicData.auctionEndsAt: unix seconds, set by the seller
 * - metadata, written by the server on each bid:
 *   - auctionBids: [{ amount, at, bidder }], oldest first. `bidder` is an anonymous key that is
 *     different on every listing.
 *   - auctionBidCount, auctionHighestBid: also there for listing cards
 *   - auctionEndsAt: the end time of the auction these bids belong to
 */

// A bid beats the highest bid by at least A$1 below A$50, A$2 from A$50 to A$99.99 and A$5 from
// A$100. The first bid is at least the starting price. [highest bid below, step], in cents.
export const BID_STEPS = [[5000, 100], [10000, 200], [Infinity, 500]];
// A bid in the last 2 minutes moves the end to 2 minutes after the bid
export const SOFT_CLOSE_SECONDS = 120;
// How long an auction runs: 24 hours, 3, 5 or 7 days (3 by default)
export const AUCTION_DURATIONS_SECONDS = [1, 3, 5, 7].map(days => days * 24 * 60 * 60);
export const DEFAULT_AUCTION_DURATION_SECONDS = 3 * 24 * 60 * 60;
// The server refuses bids over A$1,000,000 (a guard against typos)
export const MAX_BID_SUBUNITS = 100000000;
export const MIN_AUCTION_DURATION_SECONDS = 60 * 60;
export const MAX_AUCTION_DURATION_SECONDS = 30 * 24 * 60 * 60;
// The winner messages the seller within this time to arrange payment and postage
export const CONTACT_WINDOW_SECONDS = 48 * 60 * 60;

export const AUCTION_PHASE_UNSET = 'unset';
export const AUCTION_PHASE_UPCOMING = 'upcoming';
export const AUCTION_PHASE_LIVE = 'live';
export const AUCTION_PHASE_ENDED = 'ended';

/**
 * @param {Object} listing
 * @returns {boolean} true when the listing is on the auction process
 */
export const isAuctionListing = listing =>
  isAuctionProcessAlias(listing?.attributes?.publicData?.transactionProcessAlias);

/**
 * How much a bid must beat the highest bid by.
 *
 * @param {number} highest subunits
 * @returns {number} subunits
 */
export const bidStep = highest => BID_STEPS.find(([below]) => highest < below)[1];

const highestOf = bids =>
  bids.reduce((highest, bid) => (bid.amount > highest ? bid.amount : highest), 0) || null;

/**
 * The auction of a listing as it is at the given time.
 *
 * Bids are saved with the end time of their auction, so an auction the seller runs again (with a
 * new end time) starts with none. Listing cards load only the count and the highest bid.
 *
 * @param {Object} listing
 * @param {number} [nowMs] current time in milliseconds
 * @returns {Object} { phase, startsAt, endsAt, bids, bidCount, highestBid, minimumBid, currency }
 *   where times are unix seconds, amounts subunits and bids oldest first
 */
export const getAuction = (listing, nowMs = Date.now()) => {
  const { price, publicData = {}, metadata = {} } = listing?.attributes || {};
  const { auctionStartsAt: startsAt, auctionEndsAt: endsAt } = publicData;

  const hasTimes = Number.isInteger(startsAt) && Number.isInteger(endsAt);
  const isCurrentAuction = hasTimes && metadata?.auctionEndsAt === endsAt;
  const bids = isCurrentAuction && Array.isArray(metadata.auctionBids) ? metadata.auctionBids : [];
  const bidCount = isCurrentAuction ? metadata.auctionBidCount || bids.length : 0;
  const highestBid = isCurrentAuction ? metadata.auctionHighestBid || highestOf(bids) : null;
  const minimumBid = highestBid ? highestBid + bidStep(highestBid) : price?.amount ?? null;

  const now = nowMs / 1000;
  const phase = !hasTimes
    ? AUCTION_PHASE_UNSET
    : now < startsAt
    ? AUCTION_PHASE_UPCOMING
    : now < endsAt
    ? AUCTION_PHASE_LIVE
    : AUCTION_PHASE_ENDED;

  return {
    phase,
    startsAt,
    endsAt,
    bids,
    bidCount,
    highestBid,
    minimumBid,
    currency: price?.currency,
  };
};

/**
 * Splits a duration into days, hours, minutes and seconds.
 *
 * @param {number} ms
 * @returns {{ days: number, hours: number, minutes: number, seconds: number }}
 */
export const splitDuration = ms => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
};

/**
 * Time left (or until the start) as short text: "2d 3h", "3h 4m" or "4m 5s".
 *
 * @param {Object} intl
 * @param {number} ms
 * @returns {string}
 */
export const formatAuctionDuration = (intl, ms, options = {}) => {
  const { showSeconds = true } = options;
  const { days, hours, minutes, seconds } = splitDuration(ms);
  return days > 0
    ? intl.formatMessage({ id: 'Auction.durationDays' }, { days, hours })
    : hours > 0
    ? intl.formatMessage({ id: 'Auction.durationHours' }, { hours, minutes })
    : showSeconds
    ? intl.formatMessage({ id: 'Auction.durationMinutes' }, { minutes, seconds })
    : minutes > 0
    ? intl.formatMessage({ id: 'Auction.durationMinutesOnly' }, { minutes })
    : intl.formatMessage({ id: 'Auction.durationUnderMinute' });
};

const toHex = buffer =>
  Array.from(new Uint8Array(buffer))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');

/**
 * The key saved with the current member's bid on a listing, made from the member key the server
 * keeps in their private data (profile.privateData.auctionBidderKey). Lets the page show "You" on
 * the member's own bid. Same as listingBidderKey in server/services/auction/bidderKey.js.
 *
 * @param {string} memberKey
 * @param {string} listingId
 * @param {SubtleCrypto} [subtle] Web Crypto (only in secure contexts: https and localhost)
 * @returns {Promise<string|null>} 16 hex characters, null when it can't be made
 */
export const listingBidderKey = async (
  memberKey,
  listingId,
  subtle = typeof window !== 'undefined' ? window.crypto?.subtle : undefined
) => {
  if (!memberKey || !listingId || !subtle) {
    return null;
  }
  const encoder = new TextEncoder();
  const key = await subtle.importKey(
    'raw',
    encoder.encode(memberKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await subtle.sign('HMAC', key, encoder.encode(listingId));
  return toHex(signature).slice(0, 16);
};
