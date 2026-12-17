const { types } = require('sharetribe-flex-sdk');
const sharetribe = require('../sharetribe');
const { DEAL_MODE_KEY, stateAfter } = require('./processes');

const toUUID = id => (id instanceof types.UUID ? id : new types.UUID(id?.uuid || id));

const relationshipId = (entity, name) => entity?.relationships?.[name]?.data?.id?.uuid || null;

const findIncluded = (body, ref) =>
  ref
    ? (body.included || []).find(e => e.type === ref.type && e.id.uuid === ref.id.uuid) || null
    : null;

/**
 * A listing as the deal rules need it.
 *
 * @param {Object} listing Integration API listing
 * @param {Object} body the response body, with currentStock included
 * @returns {Object} { id, authorId, title, listingType, mode, isPublished, availableStock, price }
 */
const toCard = (listing, body) => {
  const stock = findIncluded(body, listing.relationships?.currentStock?.data);
  const publicData = listing.attributes.publicData || {};
  return {
    id: listing.id.uuid,
    authorId: relationshipId(listing, 'author'),
    title: listing.attributes.title,
    listingType: publicData.listingType,
    mode: publicData[DEAL_MODE_KEY] || null,
    isPublished: listing.attributes.state === 'published',
    availableStock: stock?.attributes?.quantity ?? 0,
    stockTotal: stock ? stock.attributes.quantity : null,
    price: listing.attributes.price
      ? { amount: listing.attributes.price.amount, currency: listing.attributes.price.currency }
      : null,
  };
};

/**
 * Reads cards with the Integration API, which sees them in any state.
 *
 * @param {Array<string>} listingIds
 * @returns {Promise<Map<string, Object>>} listing id -> card; missing listings are left out
 */
const fetchCards = async listingIds => {
  const cards = new Map();
  for (const id of [...new Set(listingIds)]) {
    const body = await sharetribe.showListing(id, { include: ['author', 'currentStock'] });
    if (body?.data) {
      cards.set(id, toCard(body.data, body));
    }
  }
  return cards;
};

/**
 * A deal (or an auction win) as the deal rules need it.
 *
 * @param {Object} transaction Transaction entity with customer, provider and listing relationships
 * @returns {Object}
 */
const toDeal = transaction => ({
  id: transaction.id.uuid,
  processName: transaction.attributes.processName,
  lastTransition: transaction.attributes.lastTransition,
  state: stateAfter(transaction.attributes.lastTransition),
  metadata: transaction.attributes.metadata || {},
  customerId: relationshipId(transaction, 'customer'),
  providerId: relationshipId(transaction, 'provider'),
  listingId: relationshipId(transaction, 'listing'),
});

module.exports = { toUUID, toCard, fetchCards, toDeal, relationshipId };
