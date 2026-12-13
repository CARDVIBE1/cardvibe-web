const { types } = require('sharetribe-flex-sdk');
const log = require('../../log');
const { VouchError, NOT_FOUND, NOT_OPEN } = require('./errors');
const { CUSTOMER, PROVIDER, vouchKey, vouchTransition } = require('./policy');
const { refreshVouchSummary } = require('./summary');

const relationshipId = (entity, name) => entity?.relationships?.[name]?.data?.id?.uuid || null;

/**
 * Records the member's vouch (+1) or not vouch (-1) for the other member of a transaction, then
 * updates the other member's vouch counts.
 *
 * @param {Object} params
 * @param {Object} params.sdk the member's SDK
 * @param {Object} params.trustedSdk the member's trusted SDK, for the privileged transition
 * @param {Object} params.currentUser
 * @param {string} params.transactionId
 * @param {string} params.value 'vouch' or 'not-vouch'
 * @returns {Promise<Object>} { transactionId, value }
 * @throws {VouchError}
 */
const recordVouch = async ({ sdk, trustedSdk, currentUser, transactionId, value }) => {
  const userId = currentUser.id.uuid;
  let transaction;
  try {
    const response = await sdk.transactions.show({
      id: new types.UUID(transactionId),
      include: ['customer', 'provider'],
    });
    transaction = response.data.data;
  } catch (e) {
    if ([403, 404].includes(e?.status)) {
      throw new VouchError(NOT_FOUND, 404);
    }
    throw e;
  }

  const customerId = relationshipId(transaction, 'customer');
  const providerId = relationshipId(transaction, 'provider');
  const role = userId === customerId ? CUSTOMER : userId === providerId ? PROVIDER : null;
  if (!role) {
    throw new VouchError(NOT_FOUND, 404);
  }
  const { processName, lastTransition } = transaction.attributes;
  const transition = vouchTransition({ processName, lastTransition, role });
  if (!transition) {
    throw new VouchError(NOT_OPEN, 409);
  }

  const key = vouchKey(role);
  try {
    await trustedSdk.transactions.transition({
      id: transaction.id,
      transition,
      params: { metadata: { [key]: value, [`${key}At`]: new Date().toISOString() } },
    });
  } catch (e) {
    // Someone vouched or the period ended in the meantime
    if (e?.status === 409) {
      throw new VouchError(NOT_OPEN, 409);
    }
    throw e;
  }

  const subjectId = role === CUSTOMER ? providerId : customerId;
  try {
    await refreshVouchSummary(subjectId);
  } catch (e) {
    // The vouch is saved on the transaction; the counts catch up on the next refresh
    log.error(e, 'vouch-summary-refresh-failed', { userId: subjectId });
  }
  return { transactionId: transaction.id.uuid, value };
};

module.exports = { recordVouch };
