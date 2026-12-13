const { types } = require('sharetribe-flex-sdk');
const { SALE_LISTING_TYPE, OPEN_TO_TRADE_KEY, stateAfter } = require('./processes');

const { UUID } = types;

const toUUID = id => (id instanceof UUID ? id : new UUID(id?.uuid || id));

const findIncluded = (document, ref) =>
  ref
    ? (document.included || []).find(e => e.type === ref.type && e.id.uuid === ref.id.uuid) || null
    : null;

const relationshipId = (entity, name) => entity?.relationships?.[name]?.data?.id?.uuid || null;

/**
 * A listing as the trade rules need it.
 *
 * @param {Object} document Listing response document with author and currentStock included
 * @returns {Object} { id, authorId, title, isOpenToTrade, isPublished, availableStock }
 */
const toTradeListing = document => {
  const listing = document.data;
  const stock = findIncluded(document, listing.relationships?.currentStock?.data);
  const publicData = listing.attributes.publicData || {};
  return {
    id: listing.id.uuid,
    authorId: relationshipId(listing, 'author'),
    title: listing.attributes.title,
    isOpenToTrade:
      publicData.listingType === SALE_LISTING_TYPE && publicData[OPEN_TO_TRADE_KEY] === true,
    isPublished: listing.attributes.state === 'published',
    availableStock: stock?.attributes?.quantity ?? 0,
  };
};

// A published sale listing, open to trades, with its card still available
const isTradeable = listing =>
  !!listing && listing.isOpenToTrade && listing.isPublished && listing.availableStock >= 1;

/**
 * A trade transaction as the trade rules need it.
 *
 * @param {Object} transaction Transaction entity
 * @returns {Object}
 */
const toTradeTransaction = transaction => ({
  id: transaction.id.uuid,
  processName: transaction.attributes.processName,
  lastTransition: transaction.attributes.lastTransition,
  state: stateAfter(transaction.attributes.lastTransition),
  metadata: transaction.attributes.metadata || {},
  customerId: relationshipId(transaction, 'customer'),
  providerId: relationshipId(transaction, 'provider'),
  listingId: relationshipId(transaction, 'listing'),
});

module.exports = { UUID, toUUID, toTradeListing, isTradeable, toTradeTransaction };
