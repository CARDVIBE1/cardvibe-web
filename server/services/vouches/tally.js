const { VOUCH, NOT_VOUCH } = require('./policy');

const relationshipId = (entity, name) => entity?.relationships?.[name]?.data?.id?.uuid || null;

/**
 * Counts the vouches a member got: on transactions where they were the provider, the customer's
 * vouch; where they were the customer, the provider's.
 *
 * @param {Array<Object>} transactions Transaction entities with customer and provider relationships
 * @param {string} userId
 * @returns {Object} { vouches, notVouches }
 */
const tallyVouches = (transactions, userId) =>
  transactions.reduce(
    (counts, tx) => {
      const metadata = tx.attributes?.metadata || {};
      const value =
        relationshipId(tx, 'provider') === userId
          ? metadata.vouchByCustomer
          : relationshipId(tx, 'customer') === userId
          ? metadata.vouchByProvider
          : null;
      return {
        vouches: counts.vouches + (value === VOUCH ? 1 : 0),
        notVouches: counts.notVouches + (value === NOT_VOUCH ? 1 : 0),
      };
    },
    { vouches: 0, notVouches: 0 }
  );

module.exports = { tallyVouches };
