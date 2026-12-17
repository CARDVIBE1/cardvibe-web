const sharetribe = require('../sharetribe');
const { toUUID, toDeal } = require('./cards');
const { DEAL_PROCESS, AUCTION_PROCESS, CUSTOMER, PROVIDER } = require('./processes');
const errors = require('./errors');

const { DealError } = errors;

/**
 * Reads a deal (or an auction win) as the member: they must be its customer or provider.
 *
 * @param {Object} sdk the member's SDK
 * @param {string} transactionId
 * @param {string} userId
 * @returns {Promise<Object>} { deal, role }
 * @throws {DealError} NOT_FOUND
 */
const fetchDealAsMember = async (sdk, transactionId, userId) => {
  let transaction;
  try {
    const response = await sdk.transactions.show({
      id: toUUID(transactionId),
      include: ['customer', 'provider', 'listing'],
    });
    transaction = response.data.data;
  } catch (e) {
    if ([403, 404].includes(e?.status)) {
      throw new DealError(errors.NOT_FOUND, 404);
    }
    throw e;
  }
  const deal = toDeal(transaction);
  if (![DEAL_PROCESS, AUCTION_PROCESS].includes(deal.processName)) {
    throw new DealError(errors.NOT_FOUND, 404);
  }
  const role = deal.customerId === userId ? CUSTOMER : deal.providerId === userId ? PROVIDER : null;
  if (!role) {
    throw new DealError(errors.NOT_FOUND, 404);
  }
  return { deal, role };
};

/**
 * The deal as the Integration API sees it now (the member's read may be a moment old).
 *
 * @param {string} transactionId
 * @returns {Promise<Object|null>}
 */
const fetchDeal = async transactionId => {
  const body = await sharetribe.showTransaction(transactionId, {
    include: ['customer', 'provider', 'listing'],
  });
  return body?.data ? toDeal(body.data) : null;
};

module.exports = { fetchDealAsMember, fetchDeal };
