const log = require('../../log');
const sharetribe = require('../sharetribe');
const { fetchDealAsMember, fetchDeal } = require('./deals');
const { releaseCards } = require('./holds');
const { CUSTOMER, transitions, states, otherRole } = require('./processes');
const errors = require('./errors');

const { DealError } = errors;

/**
 * After a deal is agreed (or an auction won): members arrange payment and postage themselves.
 * Each can mark their side sent, report a problem, or ask to cancel; both confirm what they
 * received in the browser (confirm-by-customer / -provider), which completes the deal.
 */

const MAX_TRACKING_LENGTH = 100;
const MAX_REASON_LENGTH = 1000;

const sentKey = role => (role === CUSTOMER ? 'sentByCustomer' : 'sentByProvider');

// Before both confirmed: the deal is still being exchanged
const IN_PROGRESS_STATES = [
  states.ACCEPTED,
  states.CONFIRMED_BY_CUSTOMER,
  states.CONFIRMED_BY_PROVIDER,
];

const DISPUTE_TRANSITION = {
  [states.ACCEPTED]: transitions.OPERATOR_DISPUTE,
  [states.CONFIRMED_BY_CUSTOMER]: transitions.OPERATOR_DISPUTE_AFTER_CUSTOMER_CONFIRMED,
  [states.CONFIRMED_BY_PROVIDER]: transitions.OPERATOR_DISPUTE_AFTER_PROVIDER_CONFIRMED,
};

const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/**
 * The member marks their side of the deal sent (cards posted, or cash paid), optionally with a
 * tracking number. It's a note for the other member; it doesn't complete anything.
 *
 * @returns {Promise<Object>} { transactionId }
 */
const markSent = async ({ sdk, currentUser, transactionId, tracking }) => {
  const { deal, role } = await fetchDealAsMember(sdk, transactionId, currentUser.id.uuid);
  if (!IN_PROGRESS_STATES.includes(deal.state)) {
    throw new DealError(errors.WRONG_STATE, 409);
  }
  await sharetribe.updateTransactionMetadata(deal.id, {
    [sentKey(role)]: {
      at: new Date().toISOString(),
      tracking: cleanText(tracking, MAX_TRACKING_LENGTH) || null,
    },
  });
  return { transactionId: deal.id };
};

/**
 * The member reports a problem. The deal is put on hold (disputed) for the CardVibe team, who
 * complete or cancel it in Console. Nothing is completed or vouched automatically.
 *
 * @returns {Promise<Object>} { transactionId }
 */
const reportProblem = async ({ sdk, currentUser, transactionId, reason }) => {
  const { deal, role } = await fetchDealAsMember(sdk, transactionId, currentUser.id.uuid);
  const transition = DISPUTE_TRANSITION[deal.state];
  const text = cleanText(reason, MAX_REASON_LENGTH);
  if (!text) {
    throw new DealError(errors.BAD_REQUEST, 400);
  }
  if (!transition) {
    throw new DealError(errors.WRONG_STATE, 409);
  }
  try {
    await sharetribe.transitionTransaction({
      transactionId: deal.id,
      transition,
      params: { metadata: { problem: { by: role, reason: text, at: new Date().toISOString() } } },
    });
  } catch (e) {
    if (e?.status === 409) {
      throw new DealError(errors.WRONG_STATE, 409);
    }
    throw e;
  }
  return { transactionId: deal.id };
};

/**
 * Makes the cards of a cancelled deal available again, once.
 *
 * @param {Object} deal
 * @returns {Promise<void>}
 */
const releaseDeal = async deal => {
  const { heldItems, holdsReleased } = deal.metadata;
  if (holdsReleased || !Array.isArray(heldItems) || heldItems.length === 0) {
    return;
  }
  await releaseCards(heldItems);
  await sharetribe.updateTransactionMetadata(deal.id, { holdsReleased: true });
};

/**
 * Cancelling before anything was sent needs both members: the first asks, the second agrees.
 * Cancelling releases the cards.
 *
 * @returns {Promise<Object>} { transactionId, cancelled }
 */
const cancelDeal = async ({ sdk, currentUser, transactionId }) => {
  const { deal, role } = await fetchDealAsMember(sdk, transactionId, currentUser.id.uuid);
  if (deal.state !== states.ACCEPTED) {
    throw new DealError(errors.WRONG_STATE, 409);
  }
  const { cancelRequestedBy, sentByCustomer, sentByProvider } = deal.metadata;
  if (sentByCustomer || sentByProvider) {
    throw new DealError(errors.ALREADY_SENT, 409);
  }
  if (cancelRequestedBy !== otherRole(role)) {
    await sharetribe.updateTransactionMetadata(deal.id, { cancelRequestedBy: role });
    return { transactionId: deal.id, cancelled: false };
  }
  try {
    await sharetribe.transitionTransaction({
      transactionId: deal.id,
      transition: transitions.OPERATOR_CANCEL,
      params: { metadata: { cancelledAt: new Date().toISOString() } },
    });
  } catch (e) {
    if (e?.status === 409) {
      throw new DealError(errors.WRONG_STATE, 409);
    }
    throw e;
  }
  try {
    await releaseDeal(await fetchDeal(deal.id));
  } catch (e) {
    // The sweep (jobs.js) releases them later
    log.error(e, 'deal-release-failed', { transactionId: deal.id });
  }
  return { transactionId: deal.id, cancelled: true };
};

/**
 * Takes back a request to cancel.
 *
 * @returns {Promise<Object>} { transactionId }
 */
const keepDeal = async ({ sdk, currentUser, transactionId }) => {
  const { deal, role } = await fetchDealAsMember(sdk, transactionId, currentUser.id.uuid);
  if (deal.state !== states.ACCEPTED || deal.metadata.cancelRequestedBy !== role) {
    throw new DealError(errors.WRONG_STATE, 409);
  }
  await sharetribe.updateTransactionMetadata(deal.id, { cancelRequestedBy: null });
  return { transactionId: deal.id };
};

module.exports = { markSent, reportProblem, cancelDeal, keepDeal, releaseDeal };
