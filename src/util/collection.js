/**
 * My Card Collection: every card a member owns is a listing. Its "Available for" choice is its
 * status: for sale, for trade, both, or Keep (not offered). Search and Home only show cards on the
 * market (see MARKET_DEAL_MODES_FILTER in util/deals.js), so a published Keep card is seen only
 * on its owner's profile and by its link.
 *
 * A card is published while it's on the market or a Keep card its owner shares; private Keep cards
 * and cards removed from the collection are closed. Drafts are left alone: the listing form
 * publishes them.
 */
import { LISTING_STATE_CLOSED, LISTING_STATE_PUBLISHED } from './types';
import { shouldBePublished } from './deals';

/**
 * Opens or closes the member's card so its state matches its collection status.
 *
 * @param {Object} sdk Marketplace API SDK
 * @param {Object} response ownListings API response with the card (data.data)
 * @param {Object} [queryParams] the query params to use for the open or close call
 * @returns {Promise<Object>} the response with the card as it is now
 */
export const syncCollectionVisibility = (sdk, response, queryParams = { expand: true }) => {
  const listing = response?.data?.data;
  const state = listing?.attributes?.state;
  const wantsPublished = shouldBePublished(listing);
  if (state === LISTING_STATE_PUBLISHED && !wantsPublished) {
    return sdk.ownListings.close({ id: listing.id }, queryParams);
  }
  if (state === LISTING_STATE_CLOSED && wantsPublished) {
    return sdk.ownListings.open({ id: listing.id }, queryParams);
  }
  return Promise.resolve(response);
};
