/**
 * CardVibe trades on the client. A trade is two linked transactions in the cardvibe-trade process
 * (see src/transactions/transactionProcessTrade.js):
 * - T1 on the wanted card: the requester is the customer, the card's owner the provider;
 * - T2 on the offered card: the owner is the customer, the requester the provider. The server
 *   starts it when the owner accepts, so both cards are held.
 *
 * Note: keep in sync with server/services/trades/processes.js
 */
import { TRADE_PROCESS_NAME, resolveLatestProcessName } from '../transactions/transaction';
import { graph as tradeGraph } from '../transactions/transactionProcessTrade';

export const SALE_LISTING_TYPE = 'sale';
// The seller's switch on a sale listing (public data, Console listing field "Open to trades")
export const OPEN_TO_TRADE_KEY = 'open_to_trade';
export const TRADE_PROCESS_ALIAS = `${TRADE_PROCESS_NAME}/release-1`;

// A member can cancel an accepted trade this long after acceptance if a card wasn't sent
export const CANCEL_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Whether a listing is a sale listing open to trades.
 *
 * @param {Object} [listing] Listing entity
 * @returns {boolean}
 */
export const isOpenToTrade = listing => {
  const publicData = listing?.attributes?.publicData || {};
  return publicData.listingType === SALE_LISTING_TYPE && publicData[OPEN_TO_TRADE_KEY] === true;
};

/**
 * Whether a transaction is a trade, and which half.
 *
 * @param {Object} [transaction]
 * @returns {boolean}
 */
export const isTradeTransaction = transaction =>
  resolveLatestProcessName(transaction?.attributes?.processName) === TRADE_PROCESS_NAME;

// T2 has the id of its trade (T1) in its metadata
export const tradeIdOfReturn = transaction =>
  isTradeTransaction(transaction)
    ? transaction.attributes.metadata?.tradeTransactionId || null
    : null;

/**
 * The state of a trade transaction, from its last transition.
 *
 * @param {Object} [transaction]
 * @returns {string|null} e.g. 'requested', 'accepted', 'sent'
 */
export const getTradeState = transaction => {
  const lastTransition = transaction?.attributes?.lastTransition;
  if (!lastTransition) {
    return null;
  }
  const found = Object.values(tradeGraph.states).find(state => state.on?.[lastTransition]);
  return found ? found.on[lastTransition] : null;
};

/**
 * Error code from a failed trade request, e.g. 'trade-listing-unavailable'.
 *
 * @param {Object} [error] Error from src/util/api.js
 * @returns {string}
 */
export const tradeErrorCode = error =>
  typeof error?.code === 'string' && error.code.startsWith('trade-') ? error.code : 'trade-failed';
