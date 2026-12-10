/**
 * Transaction process graph for auctions:
 *   - cardvibe-auction
 *
 * Each bid is its own transaction. The server places it (transition/place-bid) and, when the
 * auction ends, accepts the highest bid and declines the rest (operator transitions). The winner
 * then has 48 hours to pay on the same transaction. From the payment on, the process follows
 * default-purchase, without stock reservations.
 */

import { PAYMENT_METHOD_CARD, stripePaymentMethodInfo } from './paymentMethods';

/**
 * Transitions
 *
 * These strings must sync with values defined in Marketplace API,
 * since transaction objects given by API contain info about last transitions.
 */
export const transitions = {
  // The server places a bid for the customer. The bid amount is the order's line item.
  PLACE_BID: 'transition/place-bid',

  // When the auction ends, the server (as operator) accepts the highest bid and declines the rest.
  ACCEPT_BID: 'transition/accept-bid',
  DECLINE_BID: 'transition/decline-bid',

  // The winner pays: a PaymentIntent is created with the bid, shipping and commissions.
  REQUEST_PAYMENT: 'transition/request-payment',

  // The winner didn't start paying within 48 hours of winning.
  EXPIRE_PAYMENT_WINDOW: 'transition/expire-payment-window',

  // The rest follows the default-purchase process.
  CONFIRM_PAYMENT: 'transition/confirm-payment',
  EXPIRE_PAYMENT: 'transition/expire-payment',
  MARK_DELIVERED: 'transition/mark-delivered',
  OPERATOR_MARK_DELIVERED: 'transition/operator-mark-delivered',
  MARK_RECEIVED_FROM_PURCHASED: 'transition/mark-received-from-purchased',
  AUTO_CANCEL: 'transition/auto-cancel',
  CANCEL: 'transition/cancel',
  MARK_RECEIVED: 'transition/mark-received',
  AUTO_MARK_RECEIVED: 'transition/auto-mark-received',
  DISPUTE: 'transition/dispute',
  OPERATOR_DISPUTE: 'transition/operator-dispute',
  AUTO_CANCEL_FROM_DISPUTED: 'transition/auto-cancel-from-disputed',
  CANCEL_FROM_DISPUTED: 'transition/cancel-from-disputed',
  MARK_RECEIVED_FROM_DISPUTED: 'transition/mark-received-from-disputed',
  AUTO_COMPLETE: 'transition/auto-complete',
  REVIEW_1_BY_PROVIDER: 'transition/review-1-by-provider',
  REVIEW_2_BY_PROVIDER: 'transition/review-2-by-provider',
  REVIEW_1_BY_CUSTOMER: 'transition/review-1-by-customer',
  REVIEW_2_BY_CUSTOMER: 'transition/review-2-by-customer',
  EXPIRE_CUSTOMER_REVIEW_PERIOD: 'transition/expire-customer-review-period',
  EXPIRE_PROVIDER_REVIEW_PERIOD: 'transition/expire-provider-review-period',
  EXPIRE_REVIEW_PERIOD: 'transition/expire-review-period',
};

/**
 * States
 *
 * These constants are only for making it clear how transitions work together.
 * You should not use these constants outside of this file.
 */
export const states = {
  INITIAL: 'initial',
  BID_PLACED: 'bid-placed',
  BID_ACCEPTED: 'bid-accepted',
  BID_DECLINED: 'bid-declined',
  PENDING_PAYMENT: 'pending-payment',
  PAYMENT_EXPIRED: 'payment-expired',
  PURCHASED: 'purchased',
  DELIVERED: 'delivered',
  RECEIVED: 'received',
  DISPUTED: 'disputed',
  CANCELED: 'canceled',
  COMPLETED: 'completed',
  REVIEWED: 'reviewed',
  REVIEWED_BY_CUSTOMER: 'reviewed-by-customer',
  REVIEWED_BY_PROVIDER: 'reviewed-by-provider',
};

/**
 * Description of transaction process graph
 *
 * You should keep this in sync with transaction process defined in Marketplace API
 * (ext/transaction-processes/cardvibe-auction/process.edn).
 */
export const graph = {
  id: 'cardvibe-auction/release-1',

  initial: states.INITIAL,

  states: {
    [states.INITIAL]: {
      on: {
        [transitions.PLACE_BID]: states.BID_PLACED,
      },
    },
    [states.BID_PLACED]: {
      on: {
        [transitions.ACCEPT_BID]: states.BID_ACCEPTED,
        [transitions.DECLINE_BID]: states.BID_DECLINED,
      },
    },
    [states.BID_DECLINED]: {},
    [states.BID_ACCEPTED]: {
      on: {
        [transitions.REQUEST_PAYMENT]: states.PENDING_PAYMENT,
        [transitions.EXPIRE_PAYMENT_WINDOW]: states.PAYMENT_EXPIRED,
      },
    },
    [states.PENDING_PAYMENT]: {
      on: {
        [transitions.EXPIRE_PAYMENT]: states.PAYMENT_EXPIRED,
        [transitions.CONFIRM_PAYMENT]: states.PURCHASED,
      },
    },
    [states.PAYMENT_EXPIRED]: {},
    [states.PURCHASED]: {
      on: {
        [transitions.MARK_DELIVERED]: states.DELIVERED,
        [transitions.OPERATOR_MARK_DELIVERED]: states.DELIVERED,
        [transitions.MARK_RECEIVED_FROM_PURCHASED]: states.RECEIVED,
        [transitions.AUTO_CANCEL]: states.CANCELED,
        [transitions.CANCEL]: states.CANCELED,
      },
    },
    [states.CANCELED]: {},
    [states.DELIVERED]: {
      on: {
        [transitions.MARK_RECEIVED]: states.RECEIVED,
        [transitions.AUTO_MARK_RECEIVED]: states.RECEIVED,
        [transitions.DISPUTE]: states.DISPUTED,
        [transitions.OPERATOR_DISPUTE]: states.DISPUTED,
      },
    },
    [states.DISPUTED]: {
      on: {
        [transitions.AUTO_CANCEL_FROM_DISPUTED]: states.CANCELED,
        [transitions.CANCEL_FROM_DISPUTED]: states.CANCELED,
        [transitions.MARK_RECEIVED_FROM_DISPUTED]: states.RECEIVED,
      },
    },
    [states.RECEIVED]: {
      on: {
        [transitions.AUTO_COMPLETE]: states.COMPLETED,
      },
    },
    [states.COMPLETED]: {
      on: {
        [transitions.EXPIRE_REVIEW_PERIOD]: states.REVIEWED,
        [transitions.REVIEW_1_BY_CUSTOMER]: states.REVIEWED_BY_CUSTOMER,
        [transitions.REVIEW_1_BY_PROVIDER]: states.REVIEWED_BY_PROVIDER,
      },
    },
    [states.REVIEWED_BY_CUSTOMER]: {
      on: {
        [transitions.REVIEW_2_BY_PROVIDER]: states.REVIEWED,
        [transitions.EXPIRE_PROVIDER_REVIEW_PERIOD]: states.REVIEWED,
      },
    },
    [states.REVIEWED_BY_PROVIDER]: {
      on: {
        [transitions.REVIEW_2_BY_CUSTOMER]: states.REVIEWED,
        [transitions.EXPIRE_CUSTOMER_REVIEW_PERIOD]: states.REVIEWED,
      },
    },
    [states.REVIEWED]: { type: 'final' },
  },
};

// Transitions shown in the activity feed of the transaction page
export const isRelevantPastTransition = transition => {
  return [
    transitions.PLACE_BID,
    transitions.ACCEPT_BID,
    transitions.DECLINE_BID,
    transitions.EXPIRE_PAYMENT_WINDOW,
    transitions.CONFIRM_PAYMENT,
    transitions.AUTO_CANCEL,
    transitions.CANCEL,
    transitions.MARK_DELIVERED,
    transitions.OPERATOR_MARK_DELIVERED,
    transitions.DISPUTE,
    transitions.OPERATOR_DISPUTE,
    transitions.AUTO_COMPLETE,
    transitions.AUTO_CANCEL_FROM_DISPUTED,
    transitions.CANCEL_FROM_DISPUTED,
    transitions.REVIEW_1_BY_CUSTOMER,
    transitions.REVIEW_1_BY_PROVIDER,
    transitions.REVIEW_2_BY_CUSTOMER,
    transitions.REVIEW_2_BY_PROVIDER,
  ].includes(transition);
};

export const isCustomerReview = transition => {
  return [transitions.REVIEW_1_BY_CUSTOMER, transitions.REVIEW_2_BY_CUSTOMER].includes(transition);
};

export const isProviderReview = transition => {
  return [transitions.REVIEW_1_BY_PROVIDER, transitions.REVIEW_2_BY_PROVIDER].includes(transition);
};

// Privileged transitions go through the app's server. Bids use their own endpoint
// (/api/auctions/bid); the payment goes through /api/transition-privileged.
export const isPrivileged = transition => {
  return [transitions.PLACE_BID, transitions.REQUEST_PAYMENT].includes(transition);
};

/**
 * Client-side map of payment methods this process handles at checkout.
 * See transactionProcessPurchase.js for the structure.
 */
export const supportedPayments = {
  stripe: {
    ...stripePaymentMethodInfo(PAYMENT_METHOD_CARD),
  },
};

/**
 * Checkout transitions: the winner pays on the bid's own transaction, from the bid-accepted state.
 *
 * @param {Object} params
 * @param {string} params.paymentProcessor - e.g. 'stripe'
 * @param {string} params.paymentMethod - e.g. 'card'
 * @param {string} [params.unsupportedPaymentErrorMessage] - shared error message from transaction.js wrapper
 * @returns {{ requestPaymentTransition: string, confirmPaymentTransition: string }}
 * @throws {Error} when paymentProcessor/paymentMethod is not in supportedPayments
 */
export const getCheckoutPaymentTransitions = ({
  paymentProcessor,
  paymentMethod,
  unsupportedPaymentErrorMessage,
}) => {
  const paymentConfig = supportedPayments[paymentProcessor]?.[paymentMethod];
  if (!paymentConfig) {
    const errorMessage =
      unsupportedPaymentErrorMessage ||
      `Unsupported payment: processor=${paymentProcessor}, method=${paymentMethod}`;
    throw new Error(errorMessage);
  }

  return {
    requestPaymentTransition: transitions.REQUEST_PAYMENT,
    confirmPaymentTransition: transitions.CONFIRM_PAYMENT,
  };
};

// Check when transaction is completed (item is received and review notifications sent)
export const isCompleted = transition => {
  const txCompletedTransitions = [
    transitions.AUTO_COMPLETE,
    transitions.REVIEW_1_BY_CUSTOMER,
    transitions.REVIEW_1_BY_PROVIDER,
    transitions.REVIEW_2_BY_CUSTOMER,
    transitions.REVIEW_2_BY_PROVIDER,
    transitions.EXPIRE_REVIEW_PERIOD,
    transitions.EXPIRE_CUSTOMER_REVIEW_PERIOD,
    transitions.EXPIRE_PROVIDER_REVIEW_PERIOD,
  ];
  return txCompletedTransitions.includes(transition);
};

/**
 * Check if the payment has expired: the winner didn't pay in time, or didn't finish paying.
 *
 * @param {Object} tx transaction entity
 * @returns {boolean}
 */
export const hasPaymentExpired = tx => {
  return [transitions.EXPIRE_PAYMENT, transitions.EXPIRE_PAYMENT_WINDOW].includes(
    tx?.attributes?.lastTransition
  );
};

// Check when transaction is refunded (order did not happen)
// In these transitions action/stripe-refund-payment is called
export const isRefunded = transition => {
  const txRefundedTransitions = [
    transitions.EXPIRE_PAYMENT,
    transitions.CANCEL,
    transitions.AUTO_CANCEL,
    transitions.AUTO_CANCEL_FROM_DISPUTED,
    transitions.CANCEL_FROM_DISPUTED,
  ];
  return txRefundedTransitions.includes(transition);
};

export const statesNeedingProviderAttention = [states.PURCHASED];
export const statesNeedingCustomerAttention = [states.BID_ACCEPTED];

// A bid that hasn't won (yet): the seller doesn't see these in their sales.
export const bidOnlyTransitions = [transitions.PLACE_BID, transitions.DECLINE_BID];
