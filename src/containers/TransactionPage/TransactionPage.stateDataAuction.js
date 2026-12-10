import {
  TX_TRANSITION_ACTOR_CUSTOMER as CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER as PROVIDER,
  CONDITIONAL_RESOLVER_WILDCARD,
  ConditionalResolver,
} from '../../transactions/transaction';
import { PAYMENT_WINDOW_SECONDS } from '../../util/auction';

const DEADLINE_FORMAT = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
};

// The winner pays within 48 hours of the bid being accepted (the auction's end)
const paymentDeadline = (transaction, intl) => {
  const acceptedAt = transaction?.attributes?.lastTransitionedAt;
  return acceptedAt
    ? intl.formatDate(
        new Date(acceptedAt.getTime() + PAYMENT_WINDOW_SECONDS * 1000),
        DEADLINE_FORMAT
      )
    : '';
};

/**
 * Get state data against the auction process for TransactionPage's UI.
 * After the payment, the process is the same as the purchase process.
 *
 * @param {*} txInfo details about transaction
 * @param {*} processInfo details about process
 */
export const getStateDataForAuctionProcess = (txInfo, processInfo) => {
  const { transaction, transactionRole, intl, onCheckoutRedirect } = txInfo;
  const isShippable = transaction?.attributes?.protectedData?.deliveryMethod === 'shipping';
  const { shippingEnabled, pickupEnabled } = transaction?.listing?.attributes?.publicData || {};
  const _ = CONDITIONAL_RESOLVER_WILDCARD;

  const {
    processName,
    processState,
    states,
    transitions,
    actionButtonProps,
    leaveReviewProps,
  } = processInfo;

  return new ConditionalResolver([processState, transactionRole])
    .cond([states.BID_PLACED, CUSTOMER], () => {
      return { processName, processState, showDetailCardHeadings: true, showExtraInfo: true };
    })
    .cond([states.BID_ACCEPTED, CUSTOMER], () => {
      // The winner chooses how to get the item and pays at checkout. The breakdown there has the
      // bid, the shipping fee and the fees.
      const payButton = (deliveryMethod, buttonKey) =>
        actionButtonProps(transitions.REQUEST_PAYMENT, CUSTOMER, {
          onAction: () => onCheckoutRedirect({ deliveryMethod }),
          actionButtonTranslationId: `TransactionPage.${processName}.${CUSTOMER}.transition-request-payment.${buttonKey}`,
        });
      const offersBoth = shippingEnabled && pickupEnabled;
      const primaryButtonProps = offersBoth
        ? payButton('shipping', 'actionButtonShipping')
        : payButton(pickupEnabled ? 'pickup' : 'shipping', 'actionButton');
      const secondaryButtonProps = offersBoth ? payButton('pickup', 'actionButtonPickup') : null;
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showActionButtons: true,
        showExtraInfo: true,
        extraInfoValues: { deadline: paymentDeadline(transaction, intl) },
        primaryButtonProps,
        ...(secondaryButtonProps ? { secondaryButtonProps } : {}),
      };
    })
    .cond([states.BID_ACCEPTED, PROVIDER], () => {
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showExtraInfo: true,
        extraInfoValues: { deadline: paymentDeadline(transaction, intl) },
      };
    })
    .cond([states.PAYMENT_EXPIRED, PROVIDER], () => {
      return { processName, processState, showDetailCardHeadings: true, showExtraInfo: true };
    })
    .cond([states.PURCHASED, CUSTOMER], () => {
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showActionButtons: true,
        showExtraInfo: true,
        primaryButtonProps: actionButtonProps(transitions.MARK_RECEIVED_FROM_PURCHASED, CUSTOMER),
      };
    })
    .cond([states.PURCHASED, PROVIDER], () => {
      const actionButtonTranslationId = isShippable
        ? `TransactionPage.${processName}.${PROVIDER}.transition-mark-delivered.actionButtonShipped`
        : `TransactionPage.${processName}.${PROVIDER}.transition-mark-delivered.actionButton`;

      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showActionButtons: true,
        primaryButtonProps: actionButtonProps(transitions.MARK_DELIVERED, PROVIDER, {
          actionButtonTranslationId,
        }),
      };
    })
    .cond([states.DELIVERED, CUSTOMER], () => {
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showDispute: true,
        showActionButtons: true,
        primaryButtonProps: actionButtonProps(transitions.MARK_RECEIVED, CUSTOMER),
      };
    })
    .cond([states.COMPLETED, _], () => {
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showReviewAsFirstLink: true,
        showActionButtons: true,
        primaryButtonProps: leaveReviewProps,
      };
    })
    .cond([states.REVIEWED_BY_PROVIDER, CUSTOMER], () => {
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showReviewAsSecondLink: true,
        showActionButtons: true,
        primaryButtonProps: leaveReviewProps,
      };
    })
    .cond([states.REVIEWED_BY_CUSTOMER, PROVIDER], () => {
      return {
        processName,
        processState,
        showDetailCardHeadings: true,
        showReviewAsSecondLink: true,
        showActionButtons: true,
        primaryButtonProps: leaveReviewProps,
      };
    })
    .cond([states.REVIEWED, _], () => {
      return { processName, processState, showDetailCardHeadings: true, showReviews: true };
    })
    .default(() => {
      // Bids that are placed or didn't win, payment pending or expired, canceled and disputed
      return { processName, processState, showDetailCardHeadings: true };
    })
    .resolve();
};
