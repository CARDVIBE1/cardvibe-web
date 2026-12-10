const log = require('../../log');
const sharetribe = require('../sharetribe');
const { AUCTION_LISTING_TYPE } = require('./config');
const { nowInSeconds } = require('./policy');
const { settleAuction } = require('./settle');

// The sweep looks for auctions ending in the next 65 minutes, every hour. An auction runs for at
// least an hour, so every auction is seen by the sweep before it ends.
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;
const LOOKAHEAD_SECONDS = 65 * 60;
// After a failed end, try again a few times before leaving it to the next sweep
const RETRY_DELAY_MS = 5 * 60 * 1000;
const MAX_RETRIES = 3;
// End a little after the end time, so a bid sent in the last second has been placed
const END_DELAY_MS = 2000;
const PAGE_SIZE = 100;

// listingId -> { timer, endsAt, retries }
const timers = new Map();

const runSettle = (listingId, retries) => {
  settleAuction(listingId)
    .then(result => {
      if (result.status === 'not-ended') {
        scheduleAuctionEnd(listingId, result.endsAt);
      }
    })
    .catch(e => {
      log.error(e, 'auction-end-failed', { listingId, retries });
      if (retries < MAX_RETRIES) {
        setTimer(listingId, null, RETRY_DELAY_MS, retries + 1);
      }
    });
};

const setTimer = (listingId, endsAt, delayMs, retries = 0) => {
  const existing = timers.get(listingId);
  if (existing) {
    clearTimeout(existing.timer);
  }
  const timer = setTimeout(() => {
    timers.delete(listingId);
    runSettle(listingId, retries);
  }, delayMs);
  // Don't keep the process alive just for this timer
  timer.unref?.();
  timers.set(listingId, { timer, endsAt, retries });
};

/**
 * Ends the auction on time: sets a timer for its end time when that is within the sweep's
 * window. Later auctions are picked up by the sweep. An end time in the past ends it now.
 *
 * @param {string} listingId
 * @param {number} endsAt unix seconds
 */
const scheduleAuctionEnd = (listingId, endsAt) => {
  if (!Number.isInteger(endsAt)) {
    return;
  }
  const existing = timers.get(listingId);
  if (existing && existing.endsAt === endsAt) {
    return;
  }
  const delayMs = Math.max(0, endsAt * 1000 - Date.now()) + END_DELAY_MS;
  if (delayMs > LOOKAHEAD_SECONDS * 1000) {
    return;
  }
  setTimer(listingId, endsAt, delayMs);
};

/**
 * Finds the published auctions that end within the window (or have ended) and sets their timers.
 * One listing query per 100 auctions (5 credits each).
 */
const sweepEndingAuctions = async () => {
  const endBefore = nowInSeconds() + LOOKAHEAD_SECONDS;
  let page = 1;
  let totalPages = 1;
  do {
    const response = await sharetribe.queryListings({
      states: 'published',
      pub_listingType: AUCTION_LISTING_TYPE,
      pub_auctionEndsAt: `,${endBefore}`,
      page,
      perPage: PAGE_SIZE,
    });
    response.data.forEach(listing => {
      scheduleAuctionEnd(listing.id.uuid, listing.attributes.publicData?.auctionEndsAt);
    });
    totalPages = response.meta?.totalPages || 1;
    page += 1;
  } while (page <= totalPages);
};

/**
 * Ends auctions on time: sweeps now and every hour, and keeps a timer for each auction that ends
 * before the next sweep. Bids set timers too. Requires a long-running server process and the
 * Integration API.
 *
 * @returns {Object|null} { stop } or null when the Integration API isn't configured
 */
const startAuctionJob = () => {
  if (!sharetribe.isIntegrationApiConfigured()) {
    return null;
  }
  let running = false;
  const run = async () => {
    // A slow sweep must not overlap with the next one
    if (running) {
      return;
    }
    running = true;
    try {
      await sweepEndingAuctions();
    } catch (e) {
      log.error(e, 'auction-sweep-failed', {});
    } finally {
      running = false;
    }
  };

  run();
  const interval = setInterval(run, SWEEP_INTERVAL_MS);
  interval.unref?.();

  return {
    stop: () => {
      clearInterval(interval);
      timers.forEach(({ timer }) => clearTimeout(timer));
      timers.clear();
    },
  };
};

module.exports = { startAuctionJob, scheduleAuctionEnd, sweepEndingAuctions };
