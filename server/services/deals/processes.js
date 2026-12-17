/**
 * Names and states of CardVibe deals (ext/transaction-processes/cardvibe-deal). An auction win
 * (cardvibe-auction) is completed the same way, with the same transition names, from its
 * bid-accepted state.
 *
 * A deal's metadata, written by the server:
 * - terms: the latest terms, { providerItems, customerItems, cash, by, at } (see terms.js)
 * - acceptedAt, heldItems: when the terms were accepted and the cards held then
 * - sentByCustomer, sentByProvider: { at, tracking }, a member marked their side sent
 * - cancelRequestedBy: 'customer' | 'provider', a member asked to cancel
 * - problem: { by, reason, at }, a member reported a problem
 * - holdsReleased: true once a cancelled deal's cards are available again
 */
const DEAL_PROCESS = 'cardvibe-deal';
const DEAL_PROCESS_ALIAS = `${DEAL_PROCESS}/release-1`;
const AUCTION_PROCESS = 'cardvibe-auction';

const SALE_LISTING_TYPE = 'sale';
// Sale cards: 'sale' (sale only), 'trade' (trade only) or 'both'
const DEAL_MODE_KEY = 'deal_mode';
const modes = { SALE: 'sale', TRADE: 'trade', BOTH: 'both' };

const CUSTOMER = 'customer';
const PROVIDER = 'provider';
const otherRole = role => (role === CUSTOMER ? PROVIDER : CUSTOMER);

const transitions = {
  INQUIRE: 'transition/inquire',
  PROPOSE: 'transition/propose',
  PROPOSE_AFTER_INQUIRY: 'transition/propose-after-inquiry',
  COUNTER_BY_PROVIDER: 'transition/counter-by-provider',
  COUNTER_BY_CUSTOMER: 'transition/counter-by-customer',
  ACCEPT: 'transition/accept',
  ACCEPT_COUNTER: 'transition/accept-counter',
  DECLINE: 'transition/decline',
  DECLINE_COUNTER: 'transition/decline-counter',
  WITHDRAW: 'transition/withdraw',
  WITHDRAW_COUNTER: 'transition/withdraw-counter',
  OPERATOR_DECLINE: 'transition/operator-decline',
  OPERATOR_DECLINE_COUNTER: 'transition/operator-decline-counter',
  EXPIRE: 'transition/expire',
  EXPIRE_COUNTER: 'transition/expire-counter',
  // Auctions: the highest bid is accepted when the auction ends
  ACCEPT_BID: 'transition/accept-bid',
  CONFIRM_BY_CUSTOMER: 'transition/confirm-by-customer',
  CONFIRM_BY_PROVIDER: 'transition/confirm-by-provider',
  CONFIRM_2_BY_PROVIDER: 'transition/confirm-2-by-provider',
  CONFIRM_2_BY_CUSTOMER: 'transition/confirm-2-by-customer',
  OPERATOR_DISPUTE: 'transition/operator-dispute',
  OPERATOR_DISPUTE_AFTER_CUSTOMER_CONFIRMED: 'transition/operator-dispute-after-customer-confirmed',
  OPERATOR_DISPUTE_AFTER_PROVIDER_CONFIRMED: 'transition/operator-dispute-after-provider-confirmed',
  OPERATOR_COMPLETE: 'transition/operator-complete',
  OPERATOR_CANCEL: 'transition/operator-cancel',
  OPERATOR_CANCEL_FROM_DISPUTED: 'transition/operator-cancel-from-disputed',
  COMPLETE: 'transition/complete',
};

const states = {
  INQUIRY: 'inquiry',
  PROPOSED: 'proposed',
  COUNTERED: 'countered',
  ACCEPTED: 'accepted',
  CONFIRMED_BY_CUSTOMER: 'confirmed-by-customer',
  CONFIRMED_BY_PROVIDER: 'confirmed-by-provider',
  DISPUTED: 'disputed',
  // Both confirmed (or the team completed it): the vouch window
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  // Declined, withdrawn or expired before acceptance
  ENDED: 'ended',
  OTHER: 'other',
};

const STATE_AFTER = {
  [transitions.INQUIRE]: states.INQUIRY,
  [transitions.PROPOSE]: states.PROPOSED,
  [transitions.PROPOSE_AFTER_INQUIRY]: states.PROPOSED,
  [transitions.COUNTER_BY_CUSTOMER]: states.PROPOSED,
  [transitions.COUNTER_BY_PROVIDER]: states.COUNTERED,
  [transitions.ACCEPT]: states.ACCEPTED,
  [transitions.ACCEPT_COUNTER]: states.ACCEPTED,
  [transitions.ACCEPT_BID]: states.ACCEPTED,
  [transitions.CONFIRM_BY_CUSTOMER]: states.CONFIRMED_BY_CUSTOMER,
  [transitions.CONFIRM_BY_PROVIDER]: states.CONFIRMED_BY_PROVIDER,
  [transitions.OPERATOR_DISPUTE]: states.DISPUTED,
  [transitions.OPERATOR_DISPUTE_AFTER_CUSTOMER_CONFIRMED]: states.DISPUTED,
  [transitions.OPERATOR_DISPUTE_AFTER_PROVIDER_CONFIRMED]: states.DISPUTED,
  [transitions.CONFIRM_2_BY_CUSTOMER]: states.COMPLETED,
  [transitions.CONFIRM_2_BY_PROVIDER]: states.COMPLETED,
  [transitions.OPERATOR_COMPLETE]: states.COMPLETED,
  [transitions.COMPLETE]: states.COMPLETED,
  'transition/vouch-1-by-customer': states.COMPLETED,
  'transition/vouch-1-by-provider': states.COMPLETED,
  'transition/vouch-2-by-customer': states.COMPLETED,
  'transition/vouch-2-by-provider': states.COMPLETED,
  'transition/expire-vouch-period': states.COMPLETED,
  'transition/expire-customer-vouch-period': states.COMPLETED,
  'transition/expire-provider-vouch-period': states.COMPLETED,
  [transitions.OPERATOR_CANCEL]: states.CANCELLED,
  [transitions.OPERATOR_CANCEL_FROM_DISPUTED]: states.CANCELLED,
  [transitions.DECLINE]: states.ENDED,
  [transitions.DECLINE_COUNTER]: states.ENDED,
  [transitions.WITHDRAW]: states.ENDED,
  [transitions.WITHDRAW_COUNTER]: states.ENDED,
  [transitions.OPERATOR_DECLINE]: states.ENDED,
  [transitions.OPERATOR_DECLINE_COUNTER]: states.ENDED,
  [transitions.EXPIRE]: states.ENDED,
  [transitions.EXPIRE_COUNTER]: states.ENDED,
};

/**
 * @param {string} lastTransition
 * @returns {string} One of states
 */
const stateAfter = lastTransition => STATE_AFTER[lastTransition] || states.OTHER;

// Deals waiting for an answer
const OPEN_TRANSITIONS = [
  transitions.PROPOSE,
  transitions.PROPOSE_AFTER_INQUIRY,
  transitions.COUNTER_BY_PROVIDER,
  transitions.COUNTER_BY_CUSTOMER,
];

// Transitions the browser may not make through the template's generic privileged endpoints
const SERVER_ONLY_TRANSITIONS = [
  transitions.PROPOSE,
  transitions.PROPOSE_AFTER_INQUIRY,
  transitions.COUNTER_BY_PROVIDER,
  transitions.COUNTER_BY_CUSTOMER,
  transitions.ACCEPT,
  transitions.ACCEPT_COUNTER,
];

module.exports = {
  DEAL_PROCESS,
  DEAL_PROCESS_ALIAS,
  AUCTION_PROCESS,
  SALE_LISTING_TYPE,
  DEAL_MODE_KEY,
  modes,
  CUSTOMER,
  PROVIDER,
  otherRole,
  transitions,
  states,
  stateAfter,
  OPEN_TRANSITIONS,
  SERVER_ONLY_TRANSITIONS,
};
