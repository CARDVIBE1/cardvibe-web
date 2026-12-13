/**
 * The trade process (ext/transaction-processes/cardvibe-trade). A trade is two transactions:
 * - T1, on the wanted card: the requester is the customer, the card's owner the provider.
 *   It carries the proposal, the negotiation and the conversation.
 * - T2, on the offered card: the owner is the customer, the requester the provider. The server
 *   starts it when the owner accepts T1.
 * T1's metadata: { offeredListingId, requestedListingId, returnTransactionId, acceptedAt }.
 * T2's metadata: { tradeTransactionId }.
 */
const TRADE_PROCESS = 'cardvibe-trade';
const TRADE_PROCESS_ALIAS = `${TRADE_PROCESS}/release-1`;

// Listing type of cards that can be traded, when the seller switched trades on
const SALE_LISTING_TYPE = 'sale';
const OPEN_TO_TRADE_KEY = 'open_to_trade';

// A member can cancel an accepted trade this long after acceptance if a card wasn't sent
const CANCEL_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

const transitions = {
  REQUEST_TRADE: 'transition/request-trade',
  REQUEST_CHANGES: 'transition/request-changes',
  UPDATE_OFFER: 'transition/update-offer',
  DECLINE: 'transition/decline',
  DECLINE_AFTER_CHANGES_REQUESTED: 'transition/decline-after-changes-requested',
  WITHDRAW: 'transition/withdraw',
  WITHDRAW_AFTER_CHANGES_REQUESTED: 'transition/withdraw-after-changes-requested',
  OPERATOR_DECLINE: 'transition/operator-decline',
  OPERATOR_DECLINE_AFTER_CHANGES_REQUESTED: 'transition/operator-decline-after-changes-requested',
  EXPIRE_REQUEST: 'transition/expire-request',
  EXPIRE_CHANGES_REQUESTED: 'transition/expire-changes-requested',
  ACCEPT: 'transition/accept',
  INITIATE_RETURN: 'transition/initiate-return',
  MARK_SENT: 'transition/mark-sent',
  OPERATOR_CANCEL: 'transition/operator-cancel',
  VOUCH: 'transition/vouch',
  EXPIRE_VOUCH_PERIOD: 'transition/expire-vouch-period',
};

const states = {
  REQUESTED: 'requested',
  CHANGES_REQUESTED: 'changes-requested',
  ACCEPTED: 'accepted',
  SENT: 'sent',
  VOUCHED: 'vouched',
  ENDED: 'ended',
  OTHER: 'other',
};

const STATE_AFTER = {
  [transitions.REQUEST_TRADE]: states.REQUESTED,
  [transitions.UPDATE_OFFER]: states.REQUESTED,
  [transitions.REQUEST_CHANGES]: states.CHANGES_REQUESTED,
  [transitions.ACCEPT]: states.ACCEPTED,
  [transitions.INITIATE_RETURN]: states.ACCEPTED,
  [transitions.MARK_SENT]: states.SENT,
  [transitions.VOUCH]: states.VOUCHED,
  [transitions.EXPIRE_VOUCH_PERIOD]: states.VOUCHED,
  [transitions.DECLINE]: states.ENDED,
  [transitions.DECLINE_AFTER_CHANGES_REQUESTED]: states.ENDED,
  [transitions.WITHDRAW]: states.ENDED,
  [transitions.WITHDRAW_AFTER_CHANGES_REQUESTED]: states.ENDED,
  [transitions.OPERATOR_DECLINE]: states.ENDED,
  [transitions.OPERATOR_DECLINE_AFTER_CHANGES_REQUESTED]: states.ENDED,
  [transitions.EXPIRE_REQUEST]: states.ENDED,
  [transitions.EXPIRE_CHANGES_REQUESTED]: states.ENDED,
  [transitions.OPERATOR_CANCEL]: states.ENDED,
};

/**
 * @param {string} lastTransition
 * @returns {string} One of states
 */
const stateAfter = lastTransition => STATE_AFTER[lastTransition] || states.OTHER;

// Transitions the browser may not make through the template's generic privileged endpoints
const SERVER_ONLY_TRANSITIONS = [
  transitions.REQUEST_TRADE,
  transitions.REQUEST_CHANGES,
  transitions.UPDATE_OFFER,
  transitions.ACCEPT,
  transitions.INITIATE_RETURN,
  transitions.VOUCH,
];

module.exports = {
  TRADE_PROCESS,
  TRADE_PROCESS_ALIAS,
  SALE_LISTING_TYPE,
  OPEN_TO_TRADE_KEY,
  CANCEL_AFTER_MS,
  transitions,
  states,
  stateAfter,
  SERVER_ONLY_TRANSITIONS,
};
