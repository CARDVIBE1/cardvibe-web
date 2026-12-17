/**
 * Auction rules and names. The browser has the same rules in src/util/auction.js.
 */
module.exports = {
  AUCTION_PROCESS_NAME: 'cardvibe-auction',
  AUCTION_PROCESS_ALIAS: 'cardvibe-auction/release-1',
  AUCTION_LISTING_TYPE: 'auction',

  // A bid beats the highest bid by at least: A$1 below A$50, A$2 from A$50 to A$99.99, A$5 from
  // A$100. The first bid is at least the starting price. [highest bid below, step], in cents.
  BID_STEPS: [[5000, 100], [10000, 200], [Infinity, 500]],
  // A bid in the last 2 minutes moves the end to 2 minutes after the bid
  SOFT_CLOSE_SECONDS: 120,
  // The highest bid the server takes, a guard against typos: A$1,000,000
  MAX_BID_SUBUNITS: 100000000,

  TRANSITION_PLACE_BID: 'transition/place-bid',
  TRANSITION_ACCEPT_BID: 'transition/accept-bid',
  TRANSITION_DECLINE_BID: 'transition/decline-bid',
  // A member bid again: their earlier bid is set aside without an email
  TRANSITION_SUPERSEDE_BID: 'transition/supersede-bid',
};
