const log = require('../../log');
const sharetribe = require('../sharetribe');
const {
  AUCTION_PROCESS_NAME,
  TRANSITION_PLACE_BID,
  TRANSITION_ACCEPT_BID,
  TRANSITION_DECLINE_BID,
  TRANSITION_SUPERSEDE_BID,
} = require('./config');
const { withListingLock } = require('./lock');
const { bidOfTransaction } = require('./lineItems');
const { auctionTimes, isAuctionListing, nowInSeconds, rankBids } = require('./policy');

const PAGE_SIZE = 100;

// Bids still waiting for the end of the auction, read from the transactions (5 credits a page).
// These are the source of truth: a bid missing from the listing's list is still found here.
const fetchOpenBids = async listingId => {
  const bids = [];
  let page = 1;
  let totalPages = 1;
  do {
    const response = await sharetribe.queryTransactions({
      listingId,
      processNames: AUCTION_PROCESS_NAME,
      lastTransitions: TRANSITION_PLACE_BID,
      page,
      perPage: PAGE_SIZE,
      include: ['customer'],
    });
    response.data.forEach(tx => {
      bids.push({
        id: tx.id.uuid,
        customerId: tx.relationships?.customer?.data?.id?.uuid || null,
        amount: bidOfTransaction(tx)?.amount || 0,
        createdAt: new Date(tx.attributes.createdAt).getTime(),
      });
    });
    totalPages = response.meta?.totalPages || 1;
    page += 1;
  } while (page <= totalPages);
  return bids;
};

const transition = (transactionId, transitionName) =>
  sharetribe.transitionTransaction({ transactionId, transition: transitionName });

/**
 * Ends an auction whose end time has passed: declines the lower bids, accepts the highest
 * (the earliest one when two are equal) and closes the listing. Sharetribe emails the bidders
 * and the seller on these transitions. The winner then messages the seller within 48 hours to
 * arrange payment and postage.
 *
 * Safe to run again: the losers are declined before the winner is accepted, so a run that stops
 * half-way picks the same winner next time, and a listing that is already closed is skipped.
 *
 * Credits: listing (1), bids (5 per 100), 15 per bid, closing (5).
 *
 * @param {string} listingId
 * @returns {Promise<Object>} { status: 'settled', winnerId, declined } | { status: 'not-ended',
 *   endsAt } | { status: 'skipped' }
 */
const settleAuction = listingId =>
  withListingLock(listingId, async () => {
    const response = await sharetribe.showListing(listingId);
    const listing = response?.data;
    if (!isAuctionListing(listing) || listing.attributes.state !== 'published') {
      return { status: 'skipped' };
    }
    const { endsAt } = auctionTimes(listing);
    if (!Number.isInteger(endsAt)) {
      return { status: 'skipped' };
    }
    if (endsAt > nowInSeconds()) {
      // The seller moved the end time
      return { status: 'not-ended', endsAt };
    }

    const [winner, ...losers] = rankBids(await fetchOpenBids(listingId));

    const failed = [];
    for (const loser of losers) {
      // The winner's own earlier bids are set aside, without a "you lost" email
      const isWinners = !!winner?.customerId && loser.customerId === winner.customerId;
      try {
        await transition(loser.id, isWinners ? TRANSITION_SUPERSEDE_BID : TRANSITION_DECLINE_BID);
      } catch (e) {
        failed.push(loser.id);
        log.error(e, 'auction-decline-bid-failed', { listingId, transactionId: loser.id });
      }
    }
    if (failed.length > 0) {
      // The winner is accepted only once every lower bid is declined. Otherwise the next run
      // would take the highest bid still open for the winner.
      throw new Error(`Auction ${listingId}: ${failed.length} bid(s) could not be declined.`);
    }
    if (winner) {
      await transition(winner.id, TRANSITION_ACCEPT_BID);
    }
    await sharetribe.closeListing(listingId);

    return { status: 'settled', winnerId: winner?.id || null, declined: losers.length };
  });

module.exports = { settleAuction };
