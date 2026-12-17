const { SALE_LISTING_TYPE, modes, CUSTOMER, PROVIDER } = require('./processes');
const errors = require('./errors');

const { DealError } = errors;

/**
 * A deal's terms, without API calls:
 * {
 *   providerItems: [{ listingId, quantity }], the provider's cards the customer gets; always
 *     includes the card the deal is on,
 *   customerItems: [{ listingId, quantity }], the customer's cards the provider gets,
 *   cash: null | { amount, currency, from: 'customer' | 'provider' }, settled between members,
 * }
 * A purchase or a cash offer has cash from the customer and no customer cards; a swap has cards
 * both ways, with or without cash either way.
 */

const MAX_ITEMS_PER_SIDE = 10;
const MAX_QUANTITY = 99;
// A$1,000,000 in cents: a guard against typos
const MAX_CASH_SUBUNITS = 100000000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const invalid = () => new DealError(errors.INVALID_TERMS, 400);
const unavailable = listingId => new DealError(errors.CARD_UNAVAILABLE, 409, { listingId });

const parseItems = raw => {
  if (raw == null) {
    return [];
  }
  if (!Array.isArray(raw) || raw.length > MAX_ITEMS_PER_SIDE) {
    throw invalid();
  }
  const items = raw.map(item => {
    const listingId = item?.listingId;
    const quantity = item?.quantity == null ? 1 : item.quantity;
    if (typeof listingId !== 'string' || !UUID_PATTERN.test(listingId)) {
      throw invalid();
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw invalid();
    }
    return { listingId: listingId.toLowerCase(), quantity };
  });
  if (new Set(items.map(i => i.listingId)).size !== items.length) {
    throw invalid();
  }
  return items;
};

const parseCash = (raw, currency) => {
  if (raw == null) {
    return null;
  }
  const { amount, from } = raw;
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_CASH_SUBUNITS) {
    throw invalid();
  }
  if (![CUSTOMER, PROVIDER].includes(from)) {
    throw invalid();
  }
  return { amount, currency, from };
};

/**
 * Reads terms from a request body. Doesn't look at the cards.
 *
 * @param {Object} raw { providerItems, customerItems, cash: { amount, from } }
 * @param {string} currency the currency of the card the deal is on
 * @returns {Object} { providerItems, customerItems, cash }
 * @throws {DealError} INVALID_TERMS
 */
const parseTerms = (raw, currency) => {
  if (!raw || typeof raw !== 'object') {
    throw invalid();
  }
  const providerItems = parseItems(raw.providerItems);
  const customerItems = parseItems(raw.customerItems);
  const cash = parseCash(raw.cash, currency);
  const ids = [...providerItems, ...customerItems].map(i => i.listingId);
  if (new Set(ids).size !== ids.length) {
    throw invalid();
  }
  return { providerItems, customerItems, cash };
};

const dealMode = card => (card?.listingType === SALE_LISTING_TYPE ? card.mode || modes.SALE : null);
const isForSale = card => [modes.SALE, modes.BOTH].includes(dealMode(card));
const isForTrade = card => [modes.TRADE, modes.BOTH].includes(dealMode(card));

/**
 * Checks terms against the cards they name, as they are now.
 *
 * @param {Object} params
 * @param {Object} params.terms from parseTerms
 * @param {string} params.listingId the card the deal is on (the provider's)
 * @param {string} params.customerId
 * @param {string} params.providerId
 * @param {Map<string, Object>} params.cardsById cards from cards.js; a missing card is unavailable
 * @returns {Object} The terms
 * @throws {DealError} INVALID_TERMS or CARD_UNAVAILABLE
 */
const checkTerms = ({ terms, listingId, customerId, providerId, cardsById }) => {
  const { providerItems, customerItems, cash } = terms;
  if (!providerItems.some(i => i.listingId === listingId)) {
    throw invalid();
  }
  // The customer always gives something: cards, cash or both
  const customerGives = customerItems.length > 0 || cash?.from === CUSTOMER;
  if (!customerGives) {
    throw invalid();
  }
  const isSwap = customerItems.length > 0;
  const checkSide = (items, ownerId) =>
    items.forEach(({ listingId: id, quantity }) => {
      const card = cardsById.get(id);
      const allowed = isSwap ? isForTrade(card) : isForSale(card);
      if (
        !card ||
        card.authorId !== ownerId ||
        !card.isPublished ||
        !allowed ||
        quantity > card.availableStock
      ) {
        throw unavailable(id);
      }
    });
  checkSide(providerItems, providerId);
  checkSide(customerItems, customerId);
  if (cash && cash.currency !== cardsById.get(listingId)?.price?.currency) {
    throw invalid();
  }
  return terms;
};

// Every card in the terms with its quantity
const itemsOf = terms => [...(terms?.providerItems || []), ...(terms?.customerItems || [])];

module.exports = {
  MAX_ITEMS_PER_SIDE,
  MAX_QUANTITY,
  MAX_CASH_SUBUNITS,
  parseTerms,
  checkTerms,
  isForSale,
  isForTrade,
  dealMode,
  itemsOf,
};
