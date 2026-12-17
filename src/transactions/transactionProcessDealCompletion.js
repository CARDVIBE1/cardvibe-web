/**
 * Completing a CardVibe deal: shared by cardvibe-deal (from 'accepted') and cardvibe-auction
 * (from 'bid-accepted'), with the same transition names. No money moves through CardVibe: both
 * members confirm they received what was agreed, then each vouches (+1) or not (-1) for the
 * other within 21 days. A member can report a problem, which puts the deal on hold for the
 * CardVibe team; both members can agree to cancel before anything was sent.
 */

export const completionTransitions = {
  CONFIRM_BY_CUSTOMER: 'transition/confirm-by-customer',
  CONFIRM_BY_PROVIDER: 'transition/confirm-by-provider',
  CONFIRM_2_BY_PROVIDER: 'transition/confirm-2-by-provider',
  CONFIRM_2_BY_CUSTOMER: 'transition/confirm-2-by-customer',
  OPERATOR_DISPUTE: 'transition/operator-dispute',
  OPERATOR_DISPUTE_AFTER_CUSTOMER_CONFIRMED: 'transition/operator-dispute-after-customer-confirmed',
  OPERATOR_DISPUTE_AFTER_PROVIDER_CONFIRMED: 'transition/operator-dispute-after-provider-confirmed',
  OPERATOR_COMPLETE: 'transition/operator-complete',
  OPERATOR_CANCEL_FROM_DISPUTED: 'transition/operator-cancel-from-disputed',
  OPERATOR_CANCEL: 'transition/operator-cancel',
  COMPLETE: 'transition/complete',
  VOUCH_1_BY_CUSTOMER: 'transition/vouch-1-by-customer',
  VOUCH_1_BY_PROVIDER: 'transition/vouch-1-by-provider',
  VOUCH_2_BY_CUSTOMER: 'transition/vouch-2-by-customer',
  VOUCH_2_BY_PROVIDER: 'transition/vouch-2-by-provider',
  EXPIRE_VOUCH_PERIOD: 'transition/expire-vouch-period',
  EXPIRE_PROVIDER_VOUCH_PERIOD: 'transition/expire-provider-vouch-period',
  EXPIRE_CUSTOMER_VOUCH_PERIOD: 'transition/expire-customer-vouch-period',
};

export const completionStates = {
  CONFIRMED_BY_CUSTOMER: 'confirmed-by-customer',
  CONFIRMED_BY_PROVIDER: 'confirmed-by-provider',
  CONFIRMED: 'confirmed',
  DISPUTED: 'disputed',
  CANCELLED: 'cancelled',
  COMPLETED: 'completed',
  VOUCHED_BY_CUSTOMER: 'vouched-by-customer',
  VOUCHED_BY_PROVIDER: 'vouched-by-provider',
  VOUCHED: 'vouched',
};

const t = completionTransitions;
const s = completionStates;

/**
 * The graph's states from the accepted state on.
 *
 * @param {string} acceptedState e.g. 'accepted'
 * @returns {Object} states for the graph
 */
export const completionGraphStates = acceptedState => ({
  [acceptedState]: {
    on: {
      [t.CONFIRM_BY_CUSTOMER]: s.CONFIRMED_BY_CUSTOMER,
      [t.CONFIRM_BY_PROVIDER]: s.CONFIRMED_BY_PROVIDER,
      [t.OPERATOR_DISPUTE]: s.DISPUTED,
      [t.OPERATOR_CANCEL]: s.CANCELLED,
    },
  },
  [s.CONFIRMED_BY_CUSTOMER]: {
    on: {
      [t.CONFIRM_2_BY_PROVIDER]: s.CONFIRMED,
      [t.OPERATOR_DISPUTE_AFTER_CUSTOMER_CONFIRMED]: s.DISPUTED,
    },
  },
  [s.CONFIRMED_BY_PROVIDER]: {
    on: {
      [t.CONFIRM_2_BY_CUSTOMER]: s.CONFIRMED,
      [t.OPERATOR_DISPUTE_AFTER_PROVIDER_CONFIRMED]: s.DISPUTED,
    },
  },
  [s.DISPUTED]: {
    on: {
      [t.OPERATOR_COMPLETE]: s.CONFIRMED,
      [t.OPERATOR_CANCEL_FROM_DISPUTED]: s.CANCELLED,
    },
  },
  [s.CONFIRMED]: { on: { [t.COMPLETE]: s.COMPLETED } },
  [s.COMPLETED]: {
    on: {
      [t.VOUCH_1_BY_CUSTOMER]: s.VOUCHED_BY_CUSTOMER,
      [t.VOUCH_1_BY_PROVIDER]: s.VOUCHED_BY_PROVIDER,
      [t.EXPIRE_VOUCH_PERIOD]: s.VOUCHED,
    },
  },
  [s.VOUCHED_BY_CUSTOMER]: {
    on: {
      [t.VOUCH_2_BY_PROVIDER]: s.VOUCHED,
      [t.EXPIRE_PROVIDER_VOUCH_PERIOD]: s.VOUCHED,
    },
  },
  [s.VOUCHED_BY_PROVIDER]: {
    on: {
      [t.VOUCH_2_BY_CUSTOMER]: s.VOUCHED,
      [t.EXPIRE_CUSTOMER_VOUCH_PERIOD]: s.VOUCHED,
    },
  },
  [s.CANCELLED]: { type: 'final' },
  [s.VOUCHED]: { type: 'final' },
});

// Shown in the activity feed
export const completionRelevantTransitions = [
  t.CONFIRM_BY_CUSTOMER,
  t.CONFIRM_BY_PROVIDER,
  t.CONFIRM_2_BY_PROVIDER,
  t.CONFIRM_2_BY_CUSTOMER,
  t.OPERATOR_DISPUTE,
  t.OPERATOR_DISPUTE_AFTER_CUSTOMER_CONFIRMED,
  t.OPERATOR_DISPUTE_AFTER_PROVIDER_CONFIRMED,
  t.OPERATOR_COMPLETE,
  t.OPERATOR_CANCEL,
  t.OPERATOR_CANCEL_FROM_DISPUTED,
  t.VOUCH_1_BY_CUSTOMER,
  t.VOUCH_1_BY_PROVIDER,
  t.VOUCH_2_BY_CUSTOMER,
  t.VOUCH_2_BY_PROVIDER,
];

// The vouch transitions: vouches replace reviews
export const isCustomerVouch = transition =>
  [t.VOUCH_1_BY_CUSTOMER, t.VOUCH_2_BY_CUSTOMER].includes(transition);
export const isProviderVouch = transition =>
  [t.VOUCH_1_BY_PROVIDER, t.VOUCH_2_BY_PROVIDER].includes(transition);

export const isCompletedTransition = transition =>
  [
    t.COMPLETE,
    t.VOUCH_1_BY_CUSTOMER,
    t.VOUCH_1_BY_PROVIDER,
    t.VOUCH_2_BY_CUSTOMER,
    t.VOUCH_2_BY_PROVIDER,
    t.EXPIRE_VOUCH_PERIOD,
    t.EXPIRE_PROVIDER_VOUCH_PERIOD,
    t.EXPIRE_CUSTOMER_VOUCH_PERIOD,
  ].includes(transition);
