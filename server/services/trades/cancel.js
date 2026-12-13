const sharetribe = require('../sharetribe');
const { refreshVouchSummary, NOT_VOUCH } = require('../vouches');
const { toTradeTransaction } = require('./entities');
const { TRADE_PROCESS, CANCEL_AFTER_MS, transitions, states } = require('./processes');
const errors = require('./errors');

const { TradeError } = errors;

const INCLUDE = { include: ['customer', 'provider', 'listing'] };

const loadTrade = async transactionId => {
  const body = await sharetribe.showTransaction(transactionId, INCLUDE);
  const trade = body?.data ? toTradeTransaction(body.data) : null;
  return trade?.processName === TRADE_PROCESS ? trade : null;
};

/**
 * Both transactions of an accepted trade, from either of them.
 *
 * @param {string} transactionId T1 or T2
 * @returns {Promise<Object|null>} { t1, t2 }
 */
const loadAcceptedTrade = async transactionId => {
  const first = await loadTrade(transactionId);
  if (!first) {
    return null;
  }
  const t1 = first.metadata.tradeTransactionId
    ? await loadTrade(first.metadata.tradeTransactionId)
    : first;
  const t2 = t1?.metadata.returnTransactionId
    ? await loadTrade(t1.metadata.returnTransactionId)
    : null;
  return t1 && t2 ? { t1, t2 } : null;
};

/**
 * Cancels an accepted trade in which a card wasn't sent, at least 7 days after it was accepted.
 * - If neither member sent their card, either can cancel: both cards go back on sale.
 * - If only the member cancelling sent theirs, the other member's card goes back on sale and the
 *   member gets their Not vouch (-1) recorded against the other member, who didn't send.
 * - Once the other member has sent their card, the member can't cancel.
 *
 * @param {Object} params
 * @param {Object} params.currentUser
 * @param {string} params.transactionId T1 or T2
 * @param {Date} [params.now]
 * @returns {Promise<Object>} { cancelled: [transactionId], notVouchRecorded }
 */
const cancelTrade = async ({ currentUser, transactionId, now = new Date() }) => {
  const userId = currentUser.id.uuid;
  const trade = await loadAcceptedTrade(transactionId);
  const members = trade ? [trade.t1.customerId, trade.t1.providerId] : [];
  if (!trade || !members.includes(userId)) {
    throw new TradeError(errors.NOT_FOUND, 404);
  }
  const { t1, t2 } = trade;
  const acceptedAt = Date.parse(t1.metadata.acceptedAt);
  if (t1.state === states.ENDED || t2.state === states.ENDED || Number.isNaN(acceptedAt)) {
    throw new TradeError(errors.WRONG_STATE, 409);
  }
  // The card the member sends is on the transaction where they are the provider
  const mine = t1.providerId === userId ? t1 : t2;
  const theirs = mine === t1 ? t2 : t1;
  if (theirs.state !== states.ACCEPTED) {
    throw new TradeError(errors.OTHER_CARD_SENT, 409);
  }
  // Checked after OTHER_CARD_SENT: once the other card is sent, waiting doesn't help
  const cancelAvailableAt = acceptedAt + CANCEL_AFTER_MS;
  if (now.getTime() < cancelAvailableAt) {
    throw new TradeError(errors.CANCEL_NOT_YET, 409, {
      cancelAvailableAt: new Date(cancelAvailableAt).toISOString(),
    });
  }
  const iSent = mine.state !== states.ACCEPTED;
  const at = now.toISOString();

  await sharetribe.transitionTransaction({
    transactionId: theirs.id,
    transition: transitions.OPERATOR_CANCEL,
    params: {
      metadata: {
        cancelledBy: userId,
        cancelledAt: at,
        // On their card's transaction the member is the customer: this is their vouch about them
        ...(iSent ? { vouchByCustomer: NOT_VOUCH, vouchByCustomerAt: at } : {}),
      },
    },
  });
  const cancelled = [theirs.id];
  if (!iSent) {
    await sharetribe.transitionTransaction({
      transactionId: mine.id,
      transition: transitions.OPERATOR_CANCEL,
      params: { metadata: { cancelledBy: userId, cancelledAt: at } },
    });
    cancelled.push(mine.id);
  } else {
    await refreshVouchSummary(theirs.providerId);
  }
  return { cancelled, notVouchRecorded: iSent };
};

module.exports = { cancelTrade, loadAcceptedTrade };
