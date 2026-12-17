const flexIntegrationSdk = require('sharetribe-flex-integration-sdk');

/**
 * Sharetribe Integration API. It acts as the marketplace itself, not as a user, so it can write
 * what users can't change themselves: profile and listing metadata, user permissions, and
 * operator transitions.
 *
 * Needs SHARETRIBE_INTEGRATION_SDK_CLIENT_ID and SHARETRIBE_INTEGRATION_SDK_CLIENT_SECRET
 * (Console > Build > Advanced > Applications, an Integration API application).
 */

const { UUID } = flexIntegrationSdk.types;

const PERMISSION_ALLOW = 'permission/allow';
const PERMISSION_DENY = 'permission/deny';

let integrationSdk = null;

const isIntegrationApiConfigured = () =>
  !!(
    process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_ID &&
    process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_SECRET
  );

const getIntegrationSdk = () => {
  if (!isIntegrationApiConfigured()) {
    throw new Error('Sharetribe Integration API credentials are not set.');
  }
  if (!integrationSdk) {
    integrationSdk = flexIntegrationSdk.createInstance({
      clientId: process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_ID,
      clientSecret: process.env.SHARETRIBE_INTEGRATION_SDK_CLIENT_SECRET,
    });
  }
  return integrationSdk;
};

const toUUID = id => (id instanceof UUID ? id : new UUID(id));

/**
 * @param {string|UUID} userId
 * @returns {Promise<Object|null>} The user entity, null when there is no such user. A deleted user
 *   has `attributes.deleted: true`.
 */
const showUser = async userId => {
  try {
    const response = await getIntegrationSdk().users.show({ id: toUUID(userId) });
    return response.data.data;
  } catch (e) {
    if (e?.status === 404) {
      return null;
    }
    throw e;
  }
};

/**
 * Sets profile metadata keys. Other keys are kept; a key set to null is removed.
 *
 * @param {string|UUID} userId
 * @param {Object} metadata
 * @returns {Promise<Object>} The raw SDK response
 */
const updateUserMetadata = (userId, metadata) =>
  getIntegrationSdk().users.updateProfile({ id: toUUID(userId), metadata });

/**
 * Grants or revokes the user's rights to post listings and to start transactions.
 *
 * @param {string|UUID} userId
 * @param {Object} rights
 * @param {boolean} rights.postListings
 * @param {boolean} rights.initiateTransactions
 * @returns {Promise<Object>} The raw SDK response
 */
const updateUserPermissions = (userId, { postListings, initiateTransactions }) =>
  getIntegrationSdk().users.updatePermissions({
    id: toUUID(userId),
    postListings: postListings ? PERMISSION_ALLOW : PERMISSION_DENY,
    initiateTransactions: initiateTransactions ? PERMISSION_ALLOW : PERMISSION_DENY,
  });

/**
 * Sets profile private data keys (readable only by the user). Other keys are kept.
 *
 * @param {string|UUID} userId
 * @param {Object} privateData
 * @returns {Promise<Object>} The raw SDK response
 */
const updateUserPrivateData = (userId, privateData) =>
  getIntegrationSdk().users.updateProfile({ id: toUUID(userId), privateData });

/**
 * @param {string|UUID} listingId
 * @param {Object} [queryParams] e.g. { include: ['author'] }
 * @returns {Promise<Object|null>} The response body ({ data, included }), null when there is no
 *   such listing
 */
const showListing = async (listingId, queryParams = {}) => {
  try {
    const response = await getIntegrationSdk().listings.show({
      id: toUUID(listingId),
      ...queryParams,
    });
    return response.data;
  } catch (e) {
    if (e?.status === 404) {
      return null;
    }
    throw e;
  }
};

/**
 * Listings in any state, unless `states` narrows it down. Supports pub_* filters for keys with a
 * search schema. 100 listings per page at most.
 *
 * @param {Object} params
 * @returns {Promise<Object>} The response body ({ data, meta })
 */
const queryListings = params =>
  getIntegrationSdk()
    .listings.query(params)
    .then(response => response.data);

/**
 * Updates listing attributes. In publicData, privateData and metadata, other keys are kept.
 *
 * @param {string|UUID} listingId
 * @param {Object} attributes e.g. { metadata }
 * @returns {Promise<Object>} The raw SDK response
 */
const updateListing = (listingId, attributes) =>
  getIntegrationSdk().listings.update({ id: toUUID(listingId), ...attributes });

/**
 * Closes a published listing: it leaves the search and can't get new transactions.
 *
 * @param {string|UUID} listingId
 * @returns {Promise<Object>} The raw SDK response
 */
const closeListing = listingId => getIntegrationSdk().listings.close({ id: toUUID(listingId) });

/**
 * @param {Object} params e.g. { listingId, processNames, lastTransitions, page, perPage }
 * @returns {Promise<Object>} The response body ({ data, meta })
 */
const queryTransactions = params =>
  getIntegrationSdk()
    .transactions.query(params)
    .then(response => response.data);

/**
 * Makes an operator transition.
 *
 * @param {Object} options
 * @param {string|UUID} options.transactionId
 * @param {string} options.transition e.g. 'transition/accept-bid'
 * @param {Object} [options.params]
 * @returns {Promise<Object>} The raw SDK response
 */
/**
 * @param {string|UUID} transactionId
 * @param {Object} [queryParams] e.g. { include: ['customer', 'provider', 'listing'] }
 * @returns {Promise<Object|null>} The response body ({ data, included }), or null when not found
 */
const showTransaction = async (transactionId, queryParams = {}) => {
  try {
    const response = await getIntegrationSdk().transactions.show({
      id: toUUID(transactionId),
      ...queryParams,
    });
    return response.data;
  } catch (e) {
    if (e?.status === 404) {
      return null;
    }
    throw e;
  }
};

const transitionTransaction = ({ transactionId, transition, params = {} }) =>
  getIntegrationSdk().transactions.transition({ id: toUUID(transactionId), transition, params });

/**
 * Sets a listing's stock to `newTotal` if it is still `oldTotal`; Sharetribe answers 409
 * otherwise, so two changes at once can't both apply.
 *
 * @param {string|UUID} listingId
 * @param {number|null} oldTotal null when the listing has no stock yet
 * @param {number} newTotal
 * @returns {Promise<Object>} The raw SDK response
 */
const compareAndSetStock = (listingId, oldTotal, newTotal) =>
  getIntegrationSdk().stock.compareAndSet({ listingId: toUUID(listingId), oldTotal, newTotal });

/**
 * Updates a transaction's metadata. Top-level keys are replaced, other keys are kept.
 *
 * @param {string|UUID} transactionId
 * @param {Object} metadata
 * @returns {Promise<Object>} The raw SDK response
 */
const updateTransactionMetadata = (transactionId, metadata) =>
  getIntegrationSdk().transactions.updateMetadata({ id: toUUID(transactionId), metadata });

module.exports = {
  isIntegrationApiConfigured,
  showUser,
  updateUserMetadata,
  updateUserPermissions,
  updateUserPrivateData,
  showListing,
  queryListings,
  updateListing,
  closeListing,
  queryTransactions,
  showTransaction,
  transitionTransaction,
  compareAndSetStock,
  updateTransactionMetadata,
};
