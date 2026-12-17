import { CONDITIONAL_RESOLVER_WILDCARD, ConditionalResolver } from '../../transactions/transaction';
import { getStateDataForDealCompletion } from './InboxPage.stateDataDeal';

// Inbox rows of auction bids. A winning bid is then completed like a deal.
export const getStateDataForAuctionProcess = (txInfo, processInfo) => {
  const { transactionRole } = txInfo;
  const { processName, processState, states } = processInfo;
  const _ = CONDITIONAL_RESOLVER_WILDCARD;
  return (
    getStateDataForDealCompletion(txInfo, processInfo, states.BID_ACCEPTED) ||
    new ConditionalResolver([processState, transactionRole])
      .cond([states.BID_DECLINED, _], () => ({ processName, processState, isFinal: true }))
      .cond([states.BID_SUPERSEDED, _], () => ({ processName, processState, isFinal: true }))
      .default(() => ({ processName, processState }))
      .resolve()
  );
};
