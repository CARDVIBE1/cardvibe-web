const log = require('../../log');
const sharetribe = require('../sharetribe');
const errors = require('./errors');

const { DealError } = errors;

// A stock change that lost a race is tried again with the new total this many times
const MAX_ATTEMPTS = 4;

const readStockTotal = async listingId => {
  const body = await sharetribe.showListing(listingId, { include: ['currentStock'] });
  if (!body?.data) {
    return { exists: false, total: null };
  }
  const ref = body.data.relationships?.currentStock?.data;
  const stock = ref ? (body.included || []).find(e => e.id.uuid === ref.id.uuid) : null;
  return { exists: true, total: stock ? stock.attributes.quantity : null };
};

/**
 * Adds `delta` copies to a listing's stock (a negative delta takes copies away). Taking away
 * more copies than there are fails with CARD_UNAVAILABLE.
 *
 * @param {string} listingId
 * @param {number} delta
 * @returns {Promise<boolean>} false when the listing no longer exists
 */
const adjustStock = async (listingId, delta) => {
  for (let attempt = 1; ; attempt += 1) {
    const { exists, total } = await readStockTotal(listingId);
    if (!exists) {
      if (delta < 0) {
        throw new DealError(errors.CARD_UNAVAILABLE, 409, { listingId });
      }
      return false;
    }
    const current = total || 0;
    if (current + delta < 0) {
      throw new DealError(errors.CARD_UNAVAILABLE, 409, { listingId });
    }
    try {
      await sharetribe.compareAndSetStock(listingId, total, current + delta);
      return true;
    } catch (e) {
      // Another change got there first
      if (e?.status === 409 && attempt < MAX_ATTEMPTS) {
        continue;
      }
      throw e;
    }
  }
};

/**
 * Releases cards held for a deal: their copies are available again.
 *
 * @param {Array<Object>} items [{ listingId, quantity }]
 * @returns {Promise<void>}
 */
const releaseCards = async items => {
  for (const { listingId, quantity } of items) {
    await adjustStock(listingId, quantity);
  }
};

/**
 * Holds cards for an accepted deal: their copies are taken out of the stock, so they leave the
 * search and can't be sold or traded twice. All or nothing: if one card can't be held, the ones
 * already held are released.
 *
 * @param {Array<Object>} items [{ listingId, quantity }]
 * @returns {Promise<void>}
 * @throws {DealError} CARD_UNAVAILABLE
 */
const holdCards = async items => {
  const held = [];
  try {
    for (const item of items) {
      await adjustStock(item.listingId, -item.quantity);
      held.push(item);
    }
  } catch (e) {
    await releaseCards(held).catch(releaseError =>
      log.error(releaseError, 'deal-hold-rollback-failed', { items: held })
    );
    throw e;
  }
};

module.exports = { holdCards, releaseCards, adjustStock };
