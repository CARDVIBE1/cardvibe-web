import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { updatedEntities, denormalisedEntities } from '../../util/data';
import { storableError } from '../../util/errors';
import { createImageVariantConfig } from '../../util/sdkLoader';

import { syncCollectionVisibility } from '../../util/collection';
import { COLLECTION_REMOVED_KEY, COLLECTION_SHARED_KEY, DEAL_MODE_KEY } from '../../util/deals';

import { fetchCurrentUser } from '../../ducks/user.duck';

// CardVibe: My Collection shows every card of the member at once (tabs, counts, search and total
// value are worked out on the page), so it loads all own listings, 100 per request.
const RESULT_PAGE_SIZE = 100;
// At most this many pages (10,000 cards)
const MAX_PAGES = 100;

// ================ Selectors ================ //

/**
 * Get the denormalised own listing entities with the given IDs
 *
 * @param {Object} state the full Redux store
 * @param {Array<UUID>} listingIds listing IDs to select from the store
 */
export const getOwnListingsById = (state, listingIds) => {
  const { ownEntities } = state.ManageListingsPage;
  const resources = listingIds.map(id => ({
    id,
    type: 'ownListing',
  }));
  const throwIfNotFound = false;
  return denormalisedEntities(ownEntities, resources, throwIfNotFound);
};

// ================ Async Thunks ================ //

////////////////////////
// Query Own Listings //
////////////////////////
// Every page of the member's listings, as one response ({ data: { data, meta } })
const queryAllOwnListings = (sdk, dispatch, queryParams) => {
  const { perPage, page, ...rest } = queryParams;
  const queryPage = p =>
    sdk.ownListings.query({ ...rest, perPage, page: p }).then(response => {
      dispatch(addOwnEntities(response));
      return response;
    });
  return queryPage(1).then(first => {
    const totalPages = Math.min(first.data.meta?.totalPages || 1, MAX_PAGES);
    const rest = Array.from({ length: totalPages - 1 }, (_, i) => queryPage(i + 2));
    return Promise.all(rest).then(others => {
      const listings = [first, ...others].flatMap(r => r.data.data);
      return {
        data: {
          data: listings,
          meta: { ...first.data.meta, page: 1, totalPages: 1, totalItems: listings.length },
        },
      };
    });
  });
};

const queryOwnListingsPayloadCreator = (queryParams, { extra: sdk, dispatch, rejectWithValue }) => {
  return queryAllOwnListings(sdk, dispatch, queryParams).catch(e => {
    return rejectWithValue(storableError(e));
  });
};

export const queryOwnListingsThunk = createAsyncThunk(
  'app/ManageListingsPage/queryOwnListings',
  queryOwnListingsPayloadCreator
);
// Backward compatible wrapper for the thunk
export const queryOwnListings = queryParams => (dispatch, getState, sdk) => {
  return dispatch(queryOwnListingsThunk(queryParams)).unwrap();
};

///////////////////
// Close Listing //
///////////////////
const closeListingPayloadCreator = (listingId, { extra: sdk, rejectWithValue }) => {
  return sdk.ownListings
    .close({ id: listingId }, { expand: true })
    .then(response => response)
    .catch(e => {
      return rejectWithValue(storableError(e));
    });
};

export const closeListingThunk = createAsyncThunk(
  'app/ManageListingsPage/closeListing',
  closeListingPayloadCreator
);
// Backward compatible wrapper for the thunk
export const closeListing = listingId => (dispatch, getState, sdk) => {
  return dispatch(closeListingThunk(listingId)).unwrap();
};

//////////////////
// Open Listing //
//////////////////
const openListingPayloadCreator = (listingId, { extra: sdk, rejectWithValue }) => {
  return sdk.ownListings
    .open({ id: listingId }, { expand: true })
    .then(response => response)
    .catch(e => {
      return rejectWithValue(storableError(e));
    });
};

export const openListingThunk = createAsyncThunk(
  'app/ManageListingsPage/openListing',
  openListingPayloadCreator
);
// Backward compatible wrapper for the thunk
export const openListing = listingId => (dispatch, getState, sdk) => {
  return dispatch(openListingThunk(listingId)).unwrap();
};

///////////////////
// Discard Draft //
///////////////////

const delay = ms => new Promise(resolve => window.setTimeout(resolve, ms));

const discardDraftPayloadCreator = (listingId, thunkAPI) => {
  const { getState, extra: sdk, dispatch, rejectWithValue } = thunkAPI;
  const { queryParams } = getState().ManageListingsPage;

  return sdk.ownListings
    .discardDraft({ id: listingId }, { expand: true })
    .then(() => {
      // Return the listing update with a delay, so that the user
      // notices which listing gets removed
      return Promise.all([delay(300), queryAllOwnListings(sdk, dispatch, queryParams)]);
    })
    .then(([_, listingResponse]) => listingResponse.data)
    .catch(e => {
      return rejectWithValue(storableError(e));
    });
};

export const discardDraftThunk = createAsyncThunk(
  'app/ManageListingsPage/discardDraft',
  discardDraftPayloadCreator
);
// Backward compatible wrapper for the thunk
export const discardDraft = listingId => (dispatch, getState, sdk) => {
  return dispatch(discardDraftThunk(listingId)).unwrap();
};

/////////////////////////////
// Update a collection card //
/////////////////////////////

/**
 * Changes a card's collection status, then opens or closes it to match: e.g. a card switched to
 * Keep leaves the market, a Keep card shared on the profile is published.
 *
 * @param {Object} arg
 * @param {UUID} arg.listingId
 * @param {string} [arg.dealMode] sale, trade, both or keep
 * @param {boolean} [arg.shared] show a Keep card on the profile
 * @param {boolean} [arg.removed] remove the card from the collection (its deals are kept)
 */
const updateCardPayloadCreator = (arg, { extra: sdk, getState, rejectWithValue }) => {
  const { listingId, dealMode, shared, removed } = arg;
  const listing = getState().ManageListingsPage.ownEntities.ownListing?.[listingId.uuid];
  const publicData = {
    ...(dealMode ? { [DEAL_MODE_KEY]: dealMode } : {}),
    ...(typeof shared === 'boolean' ? { [COLLECTION_SHARED_KEY]: shared } : {}),
    ...(removed ? { [COLLECTION_REMOVED_KEY]: true } : {}),
  };
  const isDraft = listing?.attributes?.state === 'draft';
  // A removed draft is simply discarded
  if (removed && isDraft) {
    return sdk.ownListings
      .discardDraft({ id: listingId }, { expand: true })
      .then(response => ({ listing: response.data.data, discarded: true }))
      .catch(e => rejectWithValue(storableError(e)));
  }
  return sdk.ownListings
    .update({ id: listingId, publicData }, { expand: true })
    .then(response => syncCollectionVisibility(sdk, response))
    .then(response => ({ listing: response.data.data, discarded: false }))
    .catch(e => rejectWithValue(storableError(e)));
};

export const updateCardThunk = createAsyncThunk(
  'app/ManageListingsPage/updateCard',
  updateCardPayloadCreator
);
export const updateCollectionCard = arg => dispatch => dispatch(updateCardThunk(arg)).unwrap();

// ================ Slice ================ //

const resultIds = data => data.data.map(l => l.id);

const updateListingAttributes = (state, listingEntity) => {
  const oldListing = state.ownEntities.ownListing[listingEntity.id.uuid];
  const updatedListing = { ...oldListing, attributes: listingEntity.attributes };
  const ownListingEntities = {
    ...state.ownEntities.ownListing,
    [listingEntity.id.uuid]: updatedListing,
  };
  return {
    ...state,
    ownEntities: { ...state.ownEntities, ownListing: ownListingEntities },
  };
};

const manageListingsPageSlice = createSlice({
  name: 'ManageListingsPage',
  initialState: {
    pagination: null,
    queryParams: null,
    queryInProgress: false,
    queryListingsError: null,
    currentPageResultIds: [],
    ownEntities: {},
    openingListing: null,
    openingListingError: null,
    closingListing: null,
    closingListingError: null,
    discardingDraft: null,
    discardingDraftError: null,
    updatingCard: null,
    updateCardError: null,
  },
  reducers: {
    clearOpenListingError: state => {
      state.openingListing = null;
      state.openingListingError = null;
    },
    addOwnEntities: (state, action) => {
      // This works the same way as addMarketplaceEntities,
      // but we don't want to mix own listings with searched listings
      // (own listings data contains different info - e.g. exact location etc.)
      const apiResponse = action.payload.data;
      state.ownEntities = updatedEntities({ ...state.ownEntities }, apiResponse);
    },
  },
  extraReducers: builder => {
    // Query own listings
    builder
      .addCase(queryOwnListingsThunk.pending, (state, action) => {
        state.queryParams = action.meta.arg;
        state.queryInProgress = true;
        state.queryListingsError = null;
        state.currentPageResultIds = [];
      })
      .addCase(queryOwnListingsThunk.fulfilled, (state, action) => {
        state.currentPageResultIds = resultIds(action.payload.data);
        state.pagination = action.payload.data.meta;
        state.queryInProgress = false;
      })
      .addCase(queryOwnListingsThunk.rejected, (state, action) => {
        console.error(action.payload || action.error);
        state.queryInProgress = false;
        state.queryListingsError = action.payload;
      });

    // Open listing
    builder
      .addCase(openListingThunk.pending, (state, action) => {
        state.openingListing = action.meta.arg;
        state.openingListingError = null;
      })
      .addCase(openListingThunk.fulfilled, (state, action) => {
        const listing = action.payload.data.data;
        const updatedState = updateListingAttributes(state, listing);
        state.ownEntities = updatedState.ownEntities;
        state.openingListing = null;
      })
      .addCase(openListingThunk.rejected, (state, action) => {
        console.error(action.payload || action.error);
        state.openingListingError = {
          listingId: state.openingListing,
          error: action.payload,
        };
        state.openingListing = null;
      });

    // Close listing
    builder
      .addCase(closeListingThunk.pending, (state, action) => {
        state.closingListing = action.meta.arg;
        state.closingListingError = null;
      })
      .addCase(closeListingThunk.fulfilled, (state, action) => {
        const listing = action.payload.data.data;
        const updatedState = updateListingAttributes(state, listing);
        state.ownEntities = updatedState.ownEntities;
        state.closingListing = null;
      })
      .addCase(closeListingThunk.rejected, (state, action) => {
        console.error(action.payload || action.error);
        state.closingListingError = {
          listingId: state.closingListing,
          error: action.payload,
        };
        state.closingListing = null;
      });

    // Discard draft
    builder
      .addCase(discardDraftThunk.pending, (state, action) => {
        state.discardingDraft = action.meta.arg;
        state.discardingDraftError = null;
      })
      .addCase(discardDraftThunk.fulfilled, (state, action) => {
        state.currentPageResultIds = resultIds(action.payload);
        state.pagination = action.payload.meta;
        state.discardingDraft = null;
      })
      .addCase(discardDraftThunk.rejected, (state, action) => {
        console.error(action.payload || action.error);
        state.discardingDraftError = {
          listingId: state.discardingDraft,
          error: action.payload,
        };
        state.discardingDraft = null;
      });

    // Update a collection card
    builder
      .addCase(updateCardThunk.pending, (state, action) => {
        state.updatingCard = action.meta.arg.listingId;
        state.updateCardError = null;
      })
      .addCase(updateCardThunk.fulfilled, (state, action) => {
        const { listing, discarded } = action.payload;
        if (discarded) {
          state.currentPageResultIds = state.currentPageResultIds.filter(
            id => id.uuid !== listing.id.uuid
          );
        } else {
          const updatedState = updateListingAttributes(state, listing);
          state.ownEntities = updatedState.ownEntities;
        }
        state.updatingCard = null;
      })
      .addCase(updateCardThunk.rejected, (state, action) => {
        console.error(action.payload || action.error);
        state.updateCardError = { listingId: state.updatingCard, error: action.payload };
        state.updatingCard = null;
      });
  },
});

export const { clearOpenListingError, addOwnEntities } = manageListingsPageSlice.actions;
export default manageListingsPageSlice.reducer;

// ================ Load data ================ //

export const loadData = (params, search, config) => (dispatch, getState, sdk) => {
  // CardVibe: the page's tabs and search work on the loaded cards; URL params aren't sent to the API
  dispatch(clearOpenListingError());

  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;
  const aspectRatio = aspectHeight / aspectWidth;

  return Promise.all([
    dispatch(fetchCurrentUser()),
    dispatch(
      queryOwnListings({
        perPage: RESULT_PAGE_SIZE,
        include: ['images', 'currentStock'],
        'fields.image': [`variants.${variantPrefix}`, `variants.${variantPrefix}-2x`],
        ...createImageVariantConfig(`${variantPrefix}`, 400, aspectRatio),
        ...createImageVariantConfig(`${variantPrefix}-2x`, 800, aspectRatio),
        'limit.images': 1,
      })
    ),
  ])
    .then(response => {
      // const currentUser = response[0]?.data?.data;
      const ownListings = response[1]?.data?.data;
      return ownListings;
    })
    .catch(e => {
      throw e;
    });
};
