/**
 * CardVibe auction (process cardvibe-auction). No money moves through CardVibe.
 *
 * Each bid is its own transaction, placed by the server (/api/auctions/bid). A member who bids
 * again has their earlier bid set aside. When the auction ends, the server accepts the highest
 * bid and declines the rest. The winner and the seller arrange payment and postage in the
 * conversation, then confirm and vouch like a deal (transactionProcessDealCompletion.js).
 *
 * Keep in sync with ext/transaction-processes/cardvibe-auction/process.edn.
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
  // The server places a bid for the customer. The bid amount is the order's line item.
  PLACE_BID: 'transition/place-bid',
  // The member bid again: this bid is set aside, without an email
  SUPERSEDE_BID: 'transition/supersede-bid',
  // When the auction ends, the server (as operator) accepts the highest bid and declines the rest.
  ACCEPT_BID: 'transition/accept-bid',
  DECLINE_BID: 'transition/decline-bid',
  ...completionTransitions,
};

export const states = {
  INITIAL: 'initial',
  BID_PLACED: 'bid-placed',
  BID_SUPERSEDED: 'bid-superseded',
  BID_ACCEPTED: 'bid-accepted',
  BID_DECLINED: 'bid-declined',
  ...completionStates,
};

export const graph = {
  id: 'cardvibe-auction/release-1',
  initial: states.INITIAL,
  states: {
    [states.INITIAL]: { on: { [transitions.PLACE_BID]: states.BID_PLACED } },
    [states.BID_PLACED]: {
      on: {
        [transitions.SUPERSEDE_BID]: states.BID_SUPERSEDED,
        [transitions.ACCEPT_BID]: states.BID_ACCEPTED,
        [transitions.DECLINE_BID]: states.BID_DECLINED,
      },
    },
    [states.BID_SUPERSEDED]: { type: 'final' },
    [states.BID_DECLINED]: { type: 'final' },
    ...completionGraphStates(states.BID_ACCEPTED),
  },
};

// Transitions shown in the activity feed of the transaction page
export const isRelevantPastTransition = transition =>
  [
    transitions.PLACE_BID,
    transitions.ACCEPT_BID,
    transitions.DECLINE_BID,
    ...completionRelevantTransitions,
  ].includes(transition);

export const isCustomerReview = isCustomerVouch;
export const isProviderReview = isProviderVouch;

// Bids go through their own endpoint (/api/auctions/bid)
export const isPrivileged = transition => [transitions.PLACE_BID].includes(transition);

// No payments: the winner pays the seller directly
export const supportedPayments = {};
export const getCheckoutPaymentTransitions = ({ unsupportedPaymentErrorMessage }) => {
  throw new Error(unsupportedPaymentErrorMessage || 'Auctions have no payment on CardVibe');
};
export const hasPaymentExpired = () => false;

export const isCompleted = isCompletedTransition;
export const isRefunded = () => false;

export const statesNeedingProviderAttention = [
  states.BID_ACCEPTED,
  states.CONFIRMED_BY_CUSTOMER,
  states.COMPLETED,
  states.VOUCHED_BY_CUSTOMER,
];
export const statesNeedingCustomerAttention = [
  states.BID_ACCEPTED,
  states.CONFIRMED_BY_PROVIDER,
  states.COMPLETED,
  states.VOUCHED_BY_PROVIDER,
];

// A bid that hasn't won: the seller doesn't see these in their sales.
export const bidOnlyTransitions = [
  transitions.PLACE_BID,
  transitions.SUPERSEDE_BID,
  transitions.DECLINE_BID,
];
