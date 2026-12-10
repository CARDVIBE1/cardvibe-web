// Tasks waiting per listing: the last one's promise, which always resolves.
const queues = new Map();

/**
 * Runs bids and the end of an auction one at a time per listing, so two bids at the same moment
 * don't overwrite each other's update of the listing. This holds within one server process only:
 * with several processes, two bids can still race (accepted for now).
 *
 * @param {string} listingId
 * @param {Function} task () => Promise
 * @returns {Promise} The task's result
 */
const withListingLock = (listingId, task) => {
  const previous = queues.get(listingId) || Promise.resolve();
  const run = previous.then(() => task());
  const done = run.then(() => {}, () => {});
  queues.set(listingId, done);
  done.then(() => {
    if (queues.get(listingId) === done) {
      queues.delete(listingId);
    }
  });
  return run;
};

module.exports = { withListingLock };
