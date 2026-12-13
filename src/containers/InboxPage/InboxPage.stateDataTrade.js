import { CONDITIONAL_RESOLVER_WILDCARD, ConditionalResolver } from '../../transactions/transaction';

/**
 * Inbox row data for CardVibe trades (process cardvibe-trade). The inbox lists the trade (T1)
 * only; its state follows the owner's card on its way to the proposer. The trade page shows both.
 *
 * @param {Object} txInfo { transaction, transactionRole }
 * @param {Object} processInfo { processName, processState, states }
 * @returns {Object} stateData
 */
export const getStateDataForTradeProcess = (txInfo, processInfo) => {
  const { transactionRole } = txInfo;
  const { processName, processState, states } = processInfo;
  const _ = CONDITIONAL_RESOLVER_WILDCARD;
  const CUSTOMER = 'customer';
  const PROVIDER = 'provider';

  const actionFor = role =>
    role === PROVIDER
      ? { processName, processState, actionNeeded: true, isSaleNotification: true }
      : { processName, processState, actionNeeded: true, isOrderNotification: true };
  const final = () => ({ processName, processState, isFinal: true });

  return (
    new ConditionalResolver([processState, transactionRole])
      .cond([states.REQUESTED, PROVIDER], () => actionFor(PROVIDER))
      .cond([states.CHANGES_REQUESTED, CUSTOMER], () => actionFor(CUSTOMER))
      // Both members send their card
      .cond([states.ACCEPTED, _], () => actionFor(transactionRole))
      .cond([states.SENT, CUSTOMER], () => actionFor(CUSTOMER))
      .cond([states.DECLINED, _], final)
      .cond([states.WITHDRAWN, _], final)
      .cond([states.EXPIRED, _], final)
      .cond([states.CANCELLED, _], final)
      .cond([states.VOUCHED, _], final)
      .cond([states.VOUCH_EXPIRED, _], final)
      .default(() => ({ processName, processState }))
      .resolve()
  );
};
