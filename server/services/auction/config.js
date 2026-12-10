/**
 * Auction rules and names. The browser has the same rules in src/util/auction.js.
 */
module.exports = {
  AUCTION_PROCESS_NAME: 'cardvibe-auction',
  AUCTION_PROCESS_ALIAS: 'cardvibe-auction/release-1',
  AUCTION_LISTING_TYPE: 'auction',

  // A bid beats the highest bid by at least A$5. The first bid is at least the starting price.
  BID_INCREMENT_SUBUNITS: 500,
  // The highest bid the server takes, a guard against typos: A$1,000,000
  MAX_BID_SUBUNITS: 100000000,

  TRANSITION_PLACE_BID: 'transition/place-bid',
  TRANSITION_ACCEPT_BID: 'transition/accept-bid',
  TRANSITION_DECLINE_BID: 'transition/decline-bid',
};
