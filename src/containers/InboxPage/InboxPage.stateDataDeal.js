import {
  TX_TRANSITION_ACTOR_CUSTOMER as CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER as PROVIDER,
  CONDITIONAL_RESOLVER_WILDCARD,
  ConditionalResolver,
} from '../../transactions/transaction';
import { completionStates as s } from '../../transactions/transactionProcessDealCompletion';

const _ = CONDITIONAL_RESOLVER_WILDCARD;

/**
 * Inbox rows of a deal or an auction win once agreed: both members exchange and confirm, then
 * vouch. Returns null for the states before that.
 *
 * @param {Object} txInfo { transactionRole }
 * @param {Object} processInfo { processName, processState }
 * @param {string} acceptedState 'accepted' or 'bid-accepted'
 * @returns {Object|null}
 */
export const getStateDataForDealCompletion = (txInfo, processInfo, acceptedState) => {
  const { transactionRole } = txInfo;
  const { processName, processState } = processInfo;
  const action = { processName, processState, actionNeeded: true };
  const final = { processName, processState, isFinal: true };
  return new ConditionalResolver([processState, transactionRole])
    .cond([acceptedState, _], () => action)
    .cond([s.CONFIRMED_BY_CUSTOMER, PROVIDER], () => action)
    .cond([s.CONFIRMED_BY_PROVIDER, CUSTOMER], () => action)
    .cond([s.COMPLETED, _], () => action)
    .cond([s.VOUCHED_BY_PROVIDER, CUSTOMER], () => action)
    .cond([s.VOUCHED_BY_CUSTOMER, PROVIDER], () => action)
    .cond([s.CANCELLED, _], () => final)
    .cond([s.VOUCHED, _], () => final)
    .default(() => null)
    .resolve();
};

/**
 * Inbox row data for CardVibe deals (process cardvibe-deal).
 *
 * @param {Object} txInfo { transaction, transactionRole }
 * @param {Object} processInfo { processName, processState, states }
 * @returns {Object} stateData
 */
export const getStateDataForDealProcess = (txInfo, processInfo) => {
  const { transactionRole } = txInfo;
  const { processName, processState, states } = processInfo;
  const final = () => ({ processName, processState, isFinal: true });
  return (
    getStateDataForDealCompletion(txInfo, processInfo, states.ACCEPTED) ||
    new ConditionalResolver([processState, transactionRole])
      .cond([states.INQUIRY, PROVIDER], () => ({ processName, processState, actionNeeded: true }))
      .cond([states.PROPOSED, PROVIDER], () => ({
        processName,
        processState,
        actionNeeded: true,
        isSaleNotification: true,
      }))
      .cond([states.COUNTERED, CUSTOMER], () => ({
        processName,
        processState,
        actionNeeded: true,
        isOrderNotification: true,
      }))
      .cond([states.DECLINED, _], final)
      .cond([states.WITHDRAWN, _], final)
      .cond([states.EXPIRED, _], final)
      .default(() => ({ processName, processState }))
      .resolve()
  );
};
