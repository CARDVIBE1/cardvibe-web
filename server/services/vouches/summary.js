const sharetribe = require('../sharetribe');
const { tallyVouches } = require('./tally');

const PER_PAGE = 100;
const queues = new Map();

// One summary update at a time per member, so two vouches at once can't write stale counts
const withUserLock = (userId, task) => {
  const previous = queues.get(userId) || Promise.resolve();
  const run = previous.then(() => task());
  const done = run.then(() => {}, () => {});
  queues.set(userId, done);
  done.then(() => {
    if (queues.get(userId) === done) {
      queues.delete(userId);
    }
  });
  return run;
};

const fetchAllTransactions = async userId => {
  const transactions = [];
  for (let page = 1; ; page += 1) {
    const body = await sharetribe.queryTransactions({
      userId,
      page,
      perPage: PER_PAGE,
      include: ['customer', 'provider'],
    });
    transactions.push(...(body.data || []));
    if (page >= (body.meta?.totalPages || 1)) {
      return transactions;
    }
  }
};

/**
 * Counts a member's vouches again from all their transactions and saves the counts in their
 * public profile metadata as `vouches: { vouches, notVouches }`, which profiles and listing pages
 * show. Counting from scratch keeps the numbers right even if an earlier update failed.
 *
 * @param {string} userId
 * @returns {Promise<Object>} { vouches, notVouches }
 */
const refreshVouchSummary = userId =>
  withUserLock(userId, async () => {
    const counts = tallyVouches(await fetchAllTransactions(userId), userId);
    await sharetribe.updateUserMetadata(userId, { vouches: counts });
    return counts;
  });

module.exports = { refreshVouchSummary };
