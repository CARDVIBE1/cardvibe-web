/**
 * CardVibe deal (process cardvibe-deal): buying a card, a cash offer, a card swap or a swap with
 * cash, with no payment on CardVibe. The customer proposes terms on the provider's card; each
 * side can reply with new terms and the latest must be accepted. The server makes the
 * privileged transitions (server/services/deals) and holds the cards when the deal is accepted.
 * Then both members confirm what they received and vouch (transactionProcessDealCompletion.js).
 */
import {
  completionTransitions,
  completionStates,
  completionGraphStates,
  completionRelevantTransitions,
  isCompletedTransition,
  isCustomerVouch,
  isProviderVouch,
} from './transactionProcessDealCompletion';

export const transitions = {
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
  ...completionTransitions,
};

export const states = {
  INITIAL: 'initial',
  INQUIRY: 'inquiry',
  PROPOSED: 'proposed',
  COUNTERED: 'countered',
  DECLINED: 'declined',
  WITHDRAWN: 'withdrawn',
  EXPIRED: 'expired',
  ACCEPTED: 'accepted',
  ...completionStates,
};

export const graph = {
  id: 'cardvibe-deal/release-1',
  initial: states.INITIAL,
  states: {
    [states.INITIAL]: {
      on: {
        [transitions.INQUIRE]: states.INQUIRY,
        [transitions.PROPOSE]: states.PROPOSED,
      },
    },
    [states.INQUIRY]: { on: { [transitions.PROPOSE_AFTER_INQUIRY]: states.PROPOSED } },
    [states.PROPOSED]: {
      on: {
        [transitions.COUNTER_BY_PROVIDER]: states.COUNTERED,
        [transitions.ACCEPT]: states.ACCEPTED,
        [transitions.DECLINE]: states.DECLINED,
        [transitions.WITHDRAW]: states.WITHDRAWN,
        [transitions.OPERATOR_DECLINE]: states.DECLINED,
        [transitions.EXPIRE]: states.EXPIRED,
      },
    },
    [states.COUNTERED]: {
      on: {
        [transitions.COUNTER_BY_CUSTOMER]: states.PROPOSED,
        [transitions.ACCEPT_COUNTER]: states.ACCEPTED,
        [transitions.DECLINE_COUNTER]: states.DECLINED,
        [transitions.WITHDRAW_COUNTER]: states.WITHDRAWN,
        [transitions.OPERATOR_DECLINE_COUNTER]: states.DECLINED,
        [transitions.EXPIRE_COUNTER]: states.EXPIRED,
      },
    },
    [states.DECLINED]: { type: 'final' },
    [states.WITHDRAWN]: { type: 'final' },
    [states.EXPIRED]: { type: 'final' },
    ...completionGraphStates(states.ACCEPTED),
  },
};

export const isRelevantPastTransition = transition =>
  [
    transitions.INQUIRE,
    transitions.PROPOSE,
    transitions.PROPOSE_AFTER_INQUIRY,
    transitions.COUNTER_BY_PROVIDER,
    transitions.COUNTER_BY_CUSTOMER,
    transitions.ACCEPT,
    transitions.ACCEPT_COUNTER,
    transitions.DECLINE,
    transitions.DECLINE_COUNTER,
    transitions.WITHDRAW,
    transitions.WITHDRAW_COUNTER,
    transitions.OPERATOR_DECLINE,
    transitions.OPERATOR_DECLINE_COUNTER,
    transitions.EXPIRE,
    transitions.EXPIRE_COUNTER,
    ...completionRelevantTransitions,
  ].includes(transition);

export const isCustomerReview = isCustomerVouch;
export const isProviderReview = isProviderVouch;

// The browser makes the non-privileged transitions with its own SDK; the server makes the rest
export const isPrivileged = () => false;

// No payments on CardVibe deals
export const supportedPayments = {};
export const getCheckoutPaymentTransitions = ({ unsupportedPaymentErrorMessage }) => {
  throw new Error(unsupportedPaymentErrorMessage || 'Deals have no payment');
};
export const hasPaymentExpired = () => false;

export const isCompleted = isCompletedTransition;
export const isRefunded = () => false;

// The member whose turn it is: the provider answers proposals, the customer answers new terms
export const statesNeedingProviderAttention = [
  states.INQUIRY,
  states.PROPOSED,
  states.ACCEPTED,
  states.CONFIRMED_BY_CUSTOMER,
  states.COMPLETED,
  states.VOUCHED_BY_CUSTOMER,
];
export const statesNeedingCustomerAttention = [
  states.COUNTERED,
  states.ACCEPTED,
  states.CONFIRMED_BY_PROVIDER,
  states.COMPLETED,
  states.VOUCHED_BY_PROVIDER,
];
