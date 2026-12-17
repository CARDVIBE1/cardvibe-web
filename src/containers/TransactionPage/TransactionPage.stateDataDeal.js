import {
  TX_TRANSITION_ACTOR_CUSTOMER as CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER as PROVIDER,
  CONDITIONAL_RESOLVER_WILDCARD,
  ConditionalResolver,
} from '../../transactions/transaction';
import { completionStates } from '../../transactions/transactionProcessDealCompletion';

/**
 * UI data shared by deals and auction wins once completed: the members vouch with the page's
 * action buttons (Vouch / Not vouch). Before that, the deal section (DealSection) has its own
 * buttons, so the template's action buttons and price breakdown stay hidden.
 *
 * @param {Object} txInfo { transactionRole }
 * @param {Object} processInfo { processName, processState, vouchButtonProps }
 * @returns {Object|null} stateData, or null before completion
 */
export const getStateDataForDealCompletion = (txInfo, processInfo) => {
  const { transactionRole } = txInfo;
  const { processName, processState, vouchButtonProps } = processInfo;
  const _ = CONDITIONAL_RESOLVER_WILDCARD;
  const base = { processName, processState, showDetailCardHeadings: true, showBreakDown: false };
  const vouching = { ...base, showActionButtons: true, ...vouchButtonProps };

  return new ConditionalResolver([processState, transactionRole])
    .cond([completionStates.COMPLETED, _], () => vouching)
    .cond([completionStates.VOUCHED_BY_PROVIDER, CUSTOMER], () => vouching)
    .cond([completionStates.VOUCHED_BY_CUSTOMER, PROVIDER], () => vouching)
    .default(() => null)
    .resolve();
};

/**
 * UI data for CardVibe deals (process cardvibe-deal).
 *
 * @param {Object} txInfo { transaction, transactionRole, ... }
 * @param {Object} processInfo { processName, processState, vouchButtonProps }
 * @returns {Object} stateData
 */
export const getStateDataForDealProcess = (txInfo, processInfo) => {
  const { processName, processState } = processInfo;
  return (
    getStateDataForDealCompletion(txInfo, processInfo) || {
      processName,
      processState,
      showDetailCardHeadings: true,
      showActionButtons: false,
      showBreakDown: false,
    }
  );
};
