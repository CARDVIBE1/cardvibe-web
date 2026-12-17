/**
 * CardVibe deals on the client. No money moves through CardVibe: members agree terms here, then
 * arrange payment and postage themselves, confirm what they received and vouch.
 *
 * A deal (process cardvibe-deal) is on one card, its provider is the card's owner and its
 * customer the member who made the offer. Its terms are in metadata.terms:
 * { providerItems: [{ listingId, quantity }], customerItems: [...], cash: null | { amount,
 *   currency, from: 'customer' | 'provider' }, by: 'customer' | 'provider', at }
 * Auction wins (process cardvibe-auction) are completed the same way.
 *
 * Note: keep in sync with server/services/deals
 */
import {
  DEAL_PROCESS_NAME,
  AUCTION_PROCESS_NAME,
  resolveLatestProcessName,
} from '../transactions/transaction';
import { graph as dealGraph } from '../transactions/transactionProcessDeal';
import { graph as auctionGraph } from '../transactions/transactionProcessAuction';

export const SALE_LISTING_TYPE = 'sale';
export const DEAL_PROCESS_ALIAS = `${DEAL_PROCESS_NAME}/release-1`;
// How a sale card can be exchanged (public data, listing field "Available for")
export const DEAL_MODE_KEY = 'deal_mode';
export const DEAL_MODE_SALE = 'sale';
export const DEAL_MODE_TRADE = 'trade';
export const DEAL_MODE_BOTH = 'both';
export const DEAL_MODES = [DEAL_MODE_SALE, DEAL_MODE_TRADE, DEAL_MODE_BOTH];
// My Card Collection: a card the member keeps. It is never offered for a deal, and it stays out of
// search and Home. Kept private (closed or draft) unless the member shares it on their profile.
export const DEAL_MODE_KEEP = 'keep';
// Set on auction listings, so the marketplace filter below can include them
export const DEAL_MODE_AUCTION = 'auction';
// The choices of the listing form's "Available for" field
export const CARD_DEAL_MODES = [...DEAL_MODES, DEAL_MODE_KEEP];
// Search, Home and the featured rows only ask for cards that are on the market. Keep cards (and
// any listing without a deal mode) are left out.
export const MARKET_DEAL_MODES_FILTER = [...DEAL_MODES, DEAL_MODE_AUCTION].join(',');
// Public data: a Keep card the member shows on their profile (true), and a card the member
// removed from their collection (true; the listing is closed and its deals stay)
export const COLLECTION_SHARED_KEY = 'collection_shared';
export const COLLECTION_REMOVED_KEY = 'collection_removed';

export const CUSTOMER = 'customer';
export const PROVIDER = 'provider';
export const otherRole = role => (role === CUSTOMER ? PROVIDER : CUSTOMER);

// Most cards on one side of a deal, and copies of one card (server/services/deals/terms.js)
export const MAX_ITEMS_PER_SIDE = 10;
export const MAX_QUANTITY = 99;

/**
 * How a sale card can be exchanged: 'sale', 'trade', 'both' or 'keep' (not offered). Other
 * listing types: null.
 *
 * @param {Object} [listing]
 * @returns {string|null}
 */
export const dealModeOf = listing => {
  const publicData = listing?.attributes?.publicData || {};
  if (publicData.listingType !== SALE_LISTING_TYPE) {
    return null;
  }
  return CARD_DEAL_MODES.includes(publicData[DEAL_MODE_KEY])
    ? publicData[DEAL_MODE_KEY]
    : DEAL_MODE_SALE;
};

export const isKeepCard = listing => dealModeOf(listing) === DEAL_MODE_KEEP;
export const isSharedKeepCard = listing =>
  isKeepCard(listing) && listing?.attributes?.publicData?.[COLLECTION_SHARED_KEY] === true;
export const isRemovedFromCollection = listing =>
  listing?.attributes?.publicData?.[COLLECTION_REMOVED_KEY] === true;

/**
 * Whether a card of the member's collection should be published (visible to others) or closed.
 * Removed cards and private Keep cards are closed; every other card is published.
 *
 * @param {Object} [listing] own listing
 * @returns {boolean}
 */
export const shouldBePublished = listing =>
  !isRemovedFromCollection(listing) && (!isKeepCard(listing) || isSharedKeepCard(listing));

export const isForSale = listing => [DEAL_MODE_SALE, DEAL_MODE_BOTH].includes(dealModeOf(listing));
export const isForTrade = listing =>
  [DEAL_MODE_TRADE, DEAL_MODE_BOTH].includes(dealModeOf(listing));

/**
 * Whether a transaction is a deal or an auction (both complete the same way).
 *
 * @param {Object} [transaction]
 * @returns {boolean}
 */
export const isDealTransaction = transaction =>
  resolveLatestProcessName(transaction?.attributes?.processName) === DEAL_PROCESS_NAME;
export const isAuctionTransaction = transaction =>
  resolveLatestProcessName(transaction?.attributes?.processName) === AUCTION_PROCESS_NAME;

/**
 * The state of a deal or auction transaction, from its last transition.
 *
 * @param {Object} [transaction]
 * @returns {string|null} e.g. 'proposed', 'accepted', 'completed'
 */
export const getDealState = transaction => {
  const lastTransition = transaction?.attributes?.lastTransition;
  if (!lastTransition) {
    return null;
  }
  const graph = isAuctionTransaction(transaction) ? auctionGraph : dealGraph;
  const found = Object.values(graph.states).find(state => state.on?.[lastTransition]);
  return found ? found.on[lastTransition] : null;
};

/**
 * The terms of a deal. For an auction win: the card for the winning bid.
 *
 * @param {Object} transaction
 * @returns {Object|null} { providerItems, customerItems, cash, by, at }
 */
export const termsOf = transaction => {
  if (isAuctionTransaction(transaction)) {
    const listingId = transaction.listing?.id?.uuid;
    const total = (transaction.attributes.lineItems || []).find(i => i.code === 'line-item/item')
      ?.unitPrice;
    return listingId
      ? {
          providerItems: [{ listingId, quantity: 1 }],
          customerItems: [],
          cash: total ? { amount: total.amount, currency: total.currency, from: CUSTOMER } : null,
          by: CUSTOMER,
        }
      : null;
  }
  return transaction?.attributes?.metadata?.terms || null;
};

// Every card a deal names
export const listingIdsOf = terms =>
  terms
    ? [...(terms.providerItems || []), ...(terms.customerItems || [])].map(i => i.listingId)
    : [];

/**
 * The kind of a deal, for headings and the inbox.
 *
 * @param {Object} [terms]
 * @returns {string} 'purchase' | 'swap' | 'swapWithCash'
 */
export const dealKindOf = terms => {
  const hasCards = (terms?.customerItems || []).length > 0;
  return !hasCards ? 'purchase' : terms.cash ? 'swapWithCash' : 'swap';
};

/**
 * Error code from a failed deal request, e.g. 'deal-card-unavailable'.
 *
 * @param {Object} [error] Error from src/util/api.js
 * @returns {string}
 */
export const dealErrorCode = error =>
  typeof error?.code === 'string' && error.code.startsWith('deal-') ? error.code : 'deal-failed';
