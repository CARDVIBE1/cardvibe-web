const log = require('../../log');
const sharetribe = require('../sharetribe');
const { toDeal } = require('./cards');
const { releaseDeal } = require('./completion');
const { DEAL_PROCESS, transitions } = require('./processes');

// Cancelled deals whose cards weren't released yet: a deal the team cancelled in Console, or a
// release that failed. Checked every 15 minutes.
const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
const PAGE_SIZE = 100;

/**
 * Releases the cards of cancelled deals that still hold them.
 *
 * @returns {Promise<number>} How many deals were released
 */
const releaseCancelledDeals = async () => {
  let released = 0;
  let page = 1;
  let totalPages = 1;
  do {
    const body = await sharetribe.queryTransactions({
      processNames: [DEAL_PROCESS],
      lastTransitions: [transitions.OPERATOR_CANCEL, transitions.OPERATOR_CANCEL_FROM_DISPUTED],
      page,
      perPage: PAGE_SIZE,
      include: ['customer', 'provider', 'listing'],
    });
    for (const deal of (body.data || []).map(toDeal)) {
      if (deal.metadata.holdsReleased || !Array.isArray(deal.metadata.heldItems)) {
        continue;
      }
      try {
        await releaseDeal(deal);
        released += 1;
      } catch (e) {
        log.error(e, 'deal-release-failed', { transactionId: deal.id });
      }
    }
    totalPages = body.meta?.totalPages || 1;
    page += 1;
  } while (page <= totalPages);
  return released;
};

/**
 * Starts the sweep: now and every 15 minutes. Requires the Integration API.
 *
 * @returns {Object|null} { stop } or null when the Integration API isn't configured
 */
const startDealJob = () => {
  if (!sharetribe.isIntegrationApiConfigured()) {
    return null;
  }
  let running = false;
  const run = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      await releaseCancelledDeals();
    } catch (e) {
      log.error(e, 'deal-sweep-failed', {});
    } finally {
      running = false;
    }
  };
  run();
  const interval = setInterval(run, SWEEP_INTERVAL_MS);
  interval.unref?.();
  return { stop: () => clearInterval(interval) };
};

module.exports = { releaseCancelledDeals, startDealJob };
