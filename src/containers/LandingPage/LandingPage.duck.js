import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';

import * as log from '../../util/log';
import { storableError } from '../../util/errors';
import { createImageVariantConfig } from '../../util/sdkLoader';
import { fetchPageAssets } from '../../ducks/hostedAssets.duck';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { MARKET_DEAL_MODES_FILTER } from '../../util/deals';

export const ASSET_NAME = 'landing-page';

// The home page shows the newest cards in a "Recently Added" row
export const RECENT_LISTINGS_COUNT = 6;
// Trading cards are portrait, so the home page asks for 3:4 images of its own
export const CARD_IMAGE_VARIANT = 'cardvibe-card';
const CARD_ASPECT_RATIO = 4 / 3;

// ================ Async thunks ================ //

export const fetchRecentListings = createAsyncThunk(
  'LandingPage/fetchRecentListings',
  (_, { extra: sdk, dispatch, rejectWithValue }) =>
    sdk.listings
      .query({
        perPage: RECENT_LISTINGS_COUNT,
        minStock: 1,
        stockMode: 'match-undefined',
        // CardVibe: only cards on the market (not Keep cards)
        pub_deal_mode: MARKET_DEAL_MODES_FILTER,
        include: ['images'],
        'fields.listing': [
          'title',
          'price',
          'deleted',
          'state',
          'publicData.listingType',
          'publicData.transactionProcessAlias',
          'publicData.deal_mode',
          'publicData.auctionStartsAt',
          'publicData.auctionEndsAt',
          'metadata.auctionHighestBid',
          'metadata.auctionBidCount',
          'metadata.auctionEndsAt',
        ],
        'fields.image': [`variants.${CARD_IMAGE_VARIANT}`, `variants.${CARD_IMAGE_VARIANT}-2x`],
        ...createImageVariantConfig(CARD_IMAGE_VARIANT, 400, CARD_ASPECT_RATIO),
        ...createImageVariantConfig(`${CARD_IMAGE_VARIANT}-2x`, 800, CARD_ASPECT_RATIO),
        'limit.images': 1,
      })
      .then(response => {
        dispatch(addMarketplaceEntities(response));
        return response.data.data.map(listing => listing.id);
      })
      .catch(e => {
        log.error(e, 'landing-page-recent-listings-failed');
        return rejectWithValue(storableError(e));
      })
);

// ================ Slice ================ //

const initialState = {
  recentIds: [],
  recentInProgress: false,
  recentError: null,
};

const landingPageSlice = createSlice({
  name: 'LandingPage',
  initialState,
  reducers: {},
  extraReducers: builder => {
    builder
      .addCase(fetchRecentListings.pending, state => {
        state.recentInProgress = true;
        state.recentError = null;
      })
      .addCase(fetchRecentListings.fulfilled, (state, action) => {
        state.recentInProgress = false;
        state.recentIds = action.payload;
      })
      .addCase(fetchRecentListings.rejected, (state, action) => {
        state.recentInProgress = false;
        state.recentError = action.payload;
      });
  },
});

export default landingPageSlice.reducer;

// ================ Load data ================ //

export const loadData = (params, search) => dispatch => {
  const pageAsset = { landingPage: `content/pages/${ASSET_NAME}.json` };
  return Promise.all([dispatch(fetchPageAssets(pageAsset, true)), dispatch(fetchRecentListings())]);
};
