/**
 * CardVibe trade process (ext/transaction-processes/cardvibe-trade). One card for one card, no
 * money, no shipping integration. A trade is two transactions in this process:
 * - T1, on the wanted card: the requester is the customer, the card's owner the provider. It carries
 *   the proposal and the negotiation.
 * - T2, on the offered card: the owner is the customer, the requester the provider. The server
 *   starts it when the owner accepts T1 (initiate-return), so both cards are held.
 * In each, the provider sends their card (mark-sent) and the customer then vouches for them.
 *
 * The server makes the proposal, change request, new offer, accept, vouch and cancel transitions
 * (server/api/trades, server/api/vouches). The members make decline, withdraw and mark-sent here.
 *
 * Note: keep in sync with ext/transaction-processes/cardvibe-trade/process.edn
 */

export const transitions = {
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

/**
 * States
 *
 * Note: these are not read from Marketplace API. Only the last transition comes with the
 * transaction, and the state follows from the graph below.
 */
export const states = {
  INITIAL: 'initial',
  REQUESTED: 'requested',
  CHANGES_REQUESTED: 'changes-requested',
  DECLINED: 'declined',
  WITHDRAWN: 'withdrawn',
  EXPIRED: 'expired',
  ACCEPTED: 'accepted',
  SENT: 'sent',
  CANCELLED: 'cancelled',
  VOUCHED: 'vouched',
  VOUCH_EXPIRED: 'vouch-expired',
};

export const graph = {
  id: 'cardvibe-trade/release-1',
  initial: states.INITIAL,
  states: {
    [states.INITIAL]: {
      on: {
        [transitions.REQUEST_TRADE]: states.REQUESTED,
        [transitions.INITIATE_RETURN]: states.ACCEPTED,
      },
    },
    [states.REQUESTED]: {
      on: {
        [transitions.REQUEST_CHANGES]: states.CHANGES_REQUESTED,
        [transitions.DECLINE]: states.DECLINED,
        [transitions.WITHDRAW]: states.WITHDRAWN,
        [transitions.OPERATOR_DECLINE]: states.DECLINED,
        [transitions.EXPIRE_REQUEST]: states.EXPIRED,
        [transitions.ACCEPT]: states.ACCEPTED,
      },
    },
    [states.CHANGES_REQUESTED]: {
      on: {
        [transitions.UPDATE_OFFER]: states.REQUESTED,
        [transitions.DECLINE_AFTER_CHANGES_REQUESTED]: states.DECLINED,
        [transitions.WITHDRAW_AFTER_CHANGES_REQUESTED]: states.WITHDRAWN,
        [transitions.OPERATOR_DECLINE_AFTER_CHANGES_REQUESTED]: states.DECLINED,
        [transitions.EXPIRE_CHANGES_REQUESTED]: states.EXPIRED,
      },
    },
    [states.DECLINED]: { type: 'final' },
    [states.WITHDRAWN]: { type: 'final' },
    [states.EXPIRED]: { type: 'final' },
    [states.ACCEPTED]: {
      on: {
        [transitions.MARK_SENT]: states.SENT,
        [transitions.OPERATOR_CANCEL]: states.CANCELLED,
      },
    },
    [states.CANCELLED]: { type: 'final' },
    [states.SENT]: {
      on: {
        [transitions.VOUCH]: states.VOUCHED,
        [transitions.EXPIRE_VOUCH_PERIOD]: states.VOUCH_EXPIRED,
      },
    },
    [states.VOUCHED]: { type: 'final' },
    [states.VOUCH_EXPIRED]: { type: 'final' },
  },
};

// Transitions shown in the activity feed. The trade section shows the rest of the trade.
export const isRelevantPastTransition = transition => {
  return [
    transitions.REQUEST_TRADE,
    transitions.REQUEST_CHANGES,
    transitions.UPDATE_OFFER,
    transitions.DECLINE,
    transitions.DECLINE_AFTER_CHANGES_REQUESTED,
    transitions.WITHDRAW,
    transitions.WITHDRAW_AFTER_CHANGES_REQUESTED,
    transitions.OPERATOR_DECLINE,
    transitions.OPERATOR_DECLINE_AFTER_CHANGES_REQUESTED,
    transitions.EXPIRE_REQUEST,
    transitions.EXPIRE_CHANGES_REQUESTED,
    transitions.ACCEPT,
    transitions.MARK_SENT,
    transitions.OPERATOR_CANCEL,
  ].includes(transition);
};

// Vouches carry no review text
export const isCustomerReview = () => false;
export const isProviderReview = () => false;

// The privileged transitions run on the app's own trade endpoints, not the template's generic one
export const isPrivileged = () => false;

// Trades carry no payment
export const supportedPayments = {};
export const getCheckoutPaymentTransitions = ({ unsupportedPaymentErrorMessage }) => {
  throw new Error(unsupportedPaymentErrorMessage || 'Trades have no payment');
};
export const hasPaymentExpired = () => false;

export const isCompleted = transition =>
  [transitions.VOUCH, transitions.EXPIRE_VOUCH_PERIOD].includes(transition);

export const isRefunded = () => false;

// The owner answers a proposal; the requester answers a change request. Each sends their card.
export const statesNeedingProviderAttention = [states.REQUESTED, states.ACCEPTED];
export const statesNeedingCustomerAttention = [states.CHANGES_REQUESTED, states.SENT];
