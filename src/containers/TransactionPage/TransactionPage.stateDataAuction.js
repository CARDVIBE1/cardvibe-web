import { getStateDataForDealCompletion } from './TransactionPage.stateDataDeal';

/**
 * Get state data against the auction process for TransactionPage's UI. A bid shows how it went;
 * the winning bid is then completed like a deal (DealSection, then vouches). No money moves
 * through CardVibe.
 *
 * @param {*} txInfo details about transaction
 * @param {*} processInfo details about process
 */
export const getStateDataForAuctionProcess = (txInfo, processInfo) => {
  const { processName, processState, states } = processInfo;
  const isBid = [states.BID_PLACED, states.BID_SUPERSEDED, states.BID_DECLINED].includes(
    processState
  );
  return (
    getStateDataForDealCompletion(txInfo, processInfo) || {
      processName,
      processState,
      showDetailCardHeadings: true,
      showActionButtons: false,
      showBreakDown: false,
      showExtraInfo: isBid,
    }
  );
};
