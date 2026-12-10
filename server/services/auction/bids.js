const { types } = require('sharetribe-flex-sdk');
const log = require('../../log');
const { getTrustedSdk } = require('../../api-util/sdk');
const sharetribe = require('../sharetribe');
const { AUCTION_PROCESS_ALIAS, TRANSITION_PLACE_BID } = require('./config');
const { AuctionError } = require('./errors');
const { memberAuctionKey, listingBidderKey } = require('./bidderKey');
const { withListingLock } = require('./lock');
const { bidLineItems } = require('./lineItems');
const { auctionMetadata, checkBid, nowInSeconds } = require('./policy');
const { scheduleAuctionEnd } = require('./jobs');

const { Money, UUID } = types;

// The listing, its seller and whether the seller has payout details, in one request
const fetchListingWithAuthor = async listingId => {
  const response = await sharetribe.showListing(listingId, {
    include: ['author'],
    'fields.user': ['stripeConnected'],
  });
  const listing = response?.data || null;
  const authorId = listing?.relationships?.author?.data?.id?.uuid;
  const author = (response?.included || []).find(
    entity => entity.type === 'user' && entity.id?.uuid === authorId
  );
  return { listing, authorId, sellerCanBePaid: author?.attributes?.stripeConnected === true };
};

// Keeps the member's auction key in their private data, so their browser can find their bids.
const saveMemberKey = async (currentUser, memberKey) => {
  if (currentUser?.attributes?.profile?.privateData?.auctionBidderKey === memberKey) {
    return;
  }
  try {
    await sharetribe.updateUserPrivateData(currentUser.id.uuid, { auctionBidderKey: memberKey });
  } catch (e) {
    // The bid is placed; only the "You" label on the listing page waits for the next bid
    log.error(e, 'auction-member-key-save-failed', {});
  }
};

/**
 * Places a bid for the logged-in member: checks it against the auction (times, one bid per
 * member, at least the minimum), starts the bid's transaction as the member, and adds the bid to
 * the listing's bid list. Bids on one listing run one at a time.
 *
 * Credits: listing (1), token exchange (1), transaction (15), listing update (10).
 *
 * @param {Object} params
 * @param {Object} params.req Express request, with the member's session
 * @param {Object} params.res Express response
 * @param {Object} params.currentUser the member (Marketplace API current user)
 * @param {string} params.listingId
 * @param {number} params.amount subunits, in the listing's currency
 * @returns {Promise<Object>} { transactionId, auction } where auction is the listing's new
 *   auction metadata
 * @throws {AuctionError} when the bid can't be placed
 */
const placeBid = ({ req, res, currentUser, listingId, amount }) =>
  withListingLock(listingId, async () => {
    const { listing, authorId, sellerCanBePaid } = await fetchListingWithAuthor(listingId);
    const bidderId = currentUser.id.uuid;
    const memberKey = memberAuctionKey(bidderId);
    const bidderKey = listingBidderKey(memberKey, listingId);
    const now = nowInSeconds();
    const bids = checkBid({ listing, authorId, bidderId, bidderKey, amount, now, sellerCanBePaid });

    let transactionId;
    try {
      const trustedSdk = await getTrustedSdk(req, res, req.tokenStore);
      const response = await trustedSdk.transactions.initiate({
        processAlias: AUCTION_PROCESS_ALIAS,
        transition: TRANSITION_PLACE_BID,
        params: {
          listingId: new UUID(listingId),
          lineItems: bidLineItems(new Money(amount, listing.attributes.price.currency)),
        },
      });
      transactionId = response.data.data.id.uuid;
    } catch (e) {
      // Members without the right to start transactions (no membership)
      if (e?.status === 403) {
        throw new AuctionError('auction-no-permission', 403);
      }
      throw e;
    }

    const auction = auctionMetadata(listing, [...bids, { amount, at: now, bidder: bidderKey }]);
    try {
      await sharetribe.updateListing(listingId, { metadata: auction });
    } catch (e) {
      // The bid stands: the end of the auction reads the bids from the transactions. Only the
      // list on the listing page misses it.
      log.error(e, 'auction-bid-list-update-failed', { listingId, transactionId });
    }

    await saveMemberKey(currentUser, memberKey);
    scheduleAuctionEnd(listingId, auction.auctionEndsAt);
    // The bidder's own key on this listing, so their page can mark the bid as theirs
    return { transactionId, auction, bidderKey };
  });

module.exports = { placeBid };
