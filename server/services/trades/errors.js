/**
 * Errors the trade endpoints send to the browser as { code, ...details } with the HTTP status.
 * Anything else is logged and answered with a generic 500.
 */
class TradeError extends Error {
  constructor(code, status, details = {}) {
    super(code);
    this.name = 'TradeError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

module.exports = {
  TradeError,
  // The request is missing a listing or transaction id.
  BAD_REQUEST: 'trade-bad-request',
  // The wanted card can't be traded now (sold, held by another trade, or trades are off).
  LISTING_UNAVAILABLE: 'trade-listing-unavailable',
  // The member asked to trade for their own card.
  OWN_LISTING: 'trade-own-listing',
  // The offered card isn't one of the member's cards that are open to trades.
  OFFER_INVALID: 'trade-offer-invalid',
  // The member already has an open proposal for this card.
  ALREADY_PROPOSED: 'trade-already-proposed',
  // No such trade, or the member isn't part of it.
  NOT_FOUND: 'trade-not-found',
  // The member's role in the trade can't do this.
  NOT_ALLOWED: 'trade-not-allowed',
  // The trade has moved on (e.g. it was already accepted or it expired).
  WRONG_STATE: 'trade-wrong-state',
  // Cancelling isn't open yet. Details: { cancelAvailableAt }.
  CANCEL_NOT_YET: 'trade-cancel-not-yet',
  // The other member has already sent their card, so the trade can't be cancelled.
  OTHER_CARD_SENT: 'trade-other-card-sent',
  // The member isn't allowed to start transactions on the marketplace.
  NO_PERMISSION: 'trade-no-permission',
};
