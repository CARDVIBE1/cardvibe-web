/**
 * My Collection: which tab a card belongs to, its counts and the collection search.
 */
import { AUCTION_LISTING_TYPE } from '../../../config/listing/codeListingTypes';
import {
  DEAL_MODE_KEEP,
  DEAL_MODE_SALE,
  DEAL_MODE_TRADE,
  DEAL_MODE_BOTH,
  dealModeOf,
  isRemovedFromCollection,
} from '../../../util/deals';

export const TAB_ALL = 'all';
export const TAB_SALE = 'sale';
export const TAB_TRADE = 'trade';
export const TAB_KEEP = 'keep';
export const TAB_DONE = 'done';
export const TABS = [TAB_ALL, TAB_SALE, TAB_TRADE, TAB_KEEP, TAB_DONE];

export const stockOf = listing => listing?.currentStock?.attributes?.quantity ?? null;
export const isAuctionCard = listing =>
  listing?.attributes?.publicData?.listingType === AUCTION_LISTING_TYPE;

/**
 * The tabs a card shows in (besides All):
 * - Sold & traded: a sale card with no copies left (all committed to deals), or an ended auction
 * - For Sale: cards for sale or "Sale or Trade", and live auctions
 * - For Trade: cards for trade or "Sale or Trade"
 * - Keep: cards the member keeps
 *
 * @param {Object} listing own listing
 * @returns {Array<string>}
 */
export const tabsOf = listing => {
  const { state } = listing.attributes;
  if (isAuctionCard(listing)) {
    return state === 'closed' ? [TAB_DONE] : [TAB_SALE];
  }
  const mode = dealModeOf(listing);
  if (mode === DEAL_MODE_KEEP) {
    return [TAB_KEEP];
  }
  if (state !== 'draft' && stockOf(listing) === 0) {
    return [TAB_DONE];
  }
  return [
    ...([DEAL_MODE_SALE, DEAL_MODE_BOTH].includes(mode) ? [TAB_SALE] : []),
    ...([DEAL_MODE_TRADE, DEAL_MODE_BOTH].includes(mode) ? [TAB_TRADE] : []),
  ];
};

/**
 * The member's collection: every own card except those they removed.
 *
 * @param {Array<Object>} listings own listings
 * @returns {Array<Object>}
 */
export const collectionCards = listings => listings.filter(l => !isRemovedFromCollection(l));

export const countByTab = cards =>
  cards.reduce(
    (counts, card) => {
      tabsOf(card).forEach(tab => {
        counts[tab] += 1;
      });
      return counts;
    },
    { [TAB_ALL]: cards.length, [TAB_SALE]: 0, [TAB_TRADE]: 0, [TAB_KEEP]: 0, [TAB_DONE]: 0 }
  );

// Text the collection search looks in: the title, description and the card's text fields
const searchTextOf = listing => {
  const { title = '', description = '', publicData = {} } = listing.attributes;
  const fieldValues = Object.values(publicData).filter(v => typeof v === 'string');
  return [title, description, ...fieldValues].join(' ').toLowerCase();
};

/**
 * The cards of a tab, sport (level-2 category) and search words.
 *
 * @param {Array<Object>} cards
 * @param {Object} filters { tab, sport, keywords }
 * @returns {Array<Object>}
 */
export const filterCards = (cards, { tab = TAB_ALL, sport = null, keywords = '' }) => {
  const words = keywords
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return cards.filter(card => {
    if (tab !== TAB_ALL && !tabsOf(card).includes(tab)) {
      return false;
    }
    if (sport && card.attributes.publicData?.categoryLevel2 !== sport) {
      return false;
    }
    if (words.length > 0) {
      const text = searchTextOf(card);
      return words.every(word => text.includes(word));
    }
    return true;
  });
};

/**
 * The sports (level-2 categories) of the member's cards, with their names, for the sport filter.
 *
 * @param {Array<Object>} cards
 * @param {Array<Object>} categories the marketplace's category tree
 * @returns {Array<{ id: string, name: string }>}
 */
export const sportsOf = (cards, categories = []) => {
  const names = new Map();
  categories.forEach(parent =>
    (parent.subcategories || []).forEach(sub => names.set(sub.id, sub.name))
  );
  const ids = [...new Set(cards.map(c => c.attributes.publicData?.categoryLevel2).filter(Boolean))];
  return ids
    .map(id => ({ id, name: names.get(id) || id }))
    .sort((a, b) => a.name.localeCompare(b.name));
};
