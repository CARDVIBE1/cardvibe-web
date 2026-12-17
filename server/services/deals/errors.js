/**
 * Errors the deal endpoints send to the browser as { code, ...details } with the HTTP status.
 * Anything else is logged and answered with a generic 500.
 */
class DealError extends Error {
  constructor(code, status, details = {}) {
    super(code);
    this.name = 'DealError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

module.exports = {
  DealError,
  // The request is missing an id or its terms can't be read.
  BAD_REQUEST: 'deal-bad-request',
  // The terms don't add up: nothing given in return, a card twice, too many cards...
  INVALID_TERMS: 'deal-invalid-terms',
  // A card in the terms can't be part of the deal now (sold, held, closed, not for sale or
  // trade, or not enough copies). Details: { listingId }.
  CARD_UNAVAILABLE: 'deal-card-unavailable',
  // The member made an offer on their own card.
  OWN_LISTING: 'deal-own-listing',
  // The member already has an open offer on this card. Details: { transactionId }.
  ALREADY_OPEN: 'deal-already-open',
  // No such deal, or the member isn't part of it.
  NOT_FOUND: 'deal-not-found',
  // It's not this member's turn, or their role can't do this.
  NOT_ALLOWED: 'deal-not-allowed',
  // The deal has moved on (e.g. it was already accepted or it expired).
  WRONG_STATE: 'deal-wrong-state',
  // A side of the deal was already marked sent, so it can't be cancelled.
  ALREADY_SENT: 'deal-already-sent',
  // The member isn't allowed to start transactions on the marketplace.
  NO_PERMISSION: 'deal-no-permission',
};
