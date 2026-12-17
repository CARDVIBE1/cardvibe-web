import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { types as sdkTypes, createImageVariantConfig } from '../util/sdkLoader';
import { storableError } from '../util/errors';
import { isForTrade, dealErrorCode, listingIdsOf, termsOf } from '../util/deals';
import {
  proposeDeal,
  counterDeal,
  acceptDeal,
  markDealSent,
  reportDealProblem,
  cancelDeal,
  keepDeal,
  vouchTransaction,
} from '../util/api';
import { addMarketplaceEntities } from './marketplaceData.duck';
import { fetchCurrentUserNotifications } from './user.duck';

/**
 * CardVibe deals: the cards a member can offer, the cards a deal names, and the deal actions.
 * Used by the listing page (make an offer) and the deal page.
 */

const { UUID } = sdkTypes;

// Cards are portrait (3:4)
const imageParams = {
  'fields.image': ['variants.listing-card', 'variants.listing-card-2x'],
  ...createImageVariantConfig('listing-card', 400, 4 / 3),
  ...createImageVariantConfig('listing-card-2x', 800, 4 / 3),
};

const toActionError = e => ({
  code: dealErrorCode(e),
  listingId: e?.listingId || null,
  transactionId: e?.transactionId || null,
});

// Published trade cards with copies available: { id, available }
const tradeCards = response => {
  const stockById = new Map(
    (response.data.included || [])
      .filter(e => e.type === 'stock')
      .map(stock => [stock.id.uuid, stock.attributes.quantity])
  );
  return response.data.data
    .map(listing => {
      const stockRef = listing.relationships?.currentStock?.data;
      const isPublished = !listing.attributes.state || listing.attributes.state === 'published';
      const available = stockRef ? stockById.get(stockRef.id.uuid) || 0 : 0;
      return isForTrade(listing) && isPublished && available > 0
        ? { id: listing.id.uuid, available }
        : null;
    })
    .filter(Boolean);
};

// ================ Async thunks ================ //

/**
 * The current user's cards they can offer in a swap.
 *
 * @returns {Array<Object>} [{ id, available }] (ownListing entities)
 */
export const fetchOwnTradeCardsThunk = createAsyncThunk(
  'deals/fetchOwnCards',
  async (_, { dispatch, extra: sdk, rejectWithValue }) => {
    try {
      const response = await sdk.ownListings.query({
        states: ['published'],
        include: ['images', 'currentStock'],
        'limit.images': 1,
        perPage: 100,
        ...imageParams,
      });
      dispatch(addMarketplaceEntities(response));
      return tradeCards(response);
    } catch (e) {
      return rejectWithValue(storableError(e));
    }
  }
);

/**
 * Another member's cards open to trades, to add to a swap.
 *
 * @param {string} userId
 * @returns {Object} { userId, cards: [{ id, available }] } (listing entities)
 */
export const fetchMemberTradeCardsThunk = createAsyncThunk(
  'deals/fetchMemberCards',
  async (userId, { dispatch, extra: sdk, rejectWithValue }) => {
    try {
      const response = await sdk.listings.query({
        authorId: new UUID(userId),
        include: ['images', 'currentStock'],
        'limit.images': 1,
        perPage: 100,
        ...imageParams,
      });
      dispatch(addMarketplaceEntities(response));
      return { userId, cards: tradeCards(response) };
    } catch (e) {
      return rejectWithValue(storableError(e));
    }
  }
);

/**
 * The cards a deal names, as listing entities. A card that was closed since stays without
 * details.
 *
 * @param {Object} transaction the deal
 * @returns {Object} { transactionId, listingIds }
 */
export const fetchDealCardsThunk = createAsyncThunk(
  'deals/fetchCards',
  async (transaction, { dispatch, extra: sdk }) => {
    const ids = listingIdsOf(termsOf(transaction));
    const found = await Promise.all(
      ids.map(id =>
        sdk.listings
          .show({ id: new UUID(id), include: ['images'], ...imageParams })
          .then(response => {
            dispatch(addMarketplaceEntities(response));
            return id;
          })
          .catch(() => null)
      )
    );
    return { transactionId: transaction.id.uuid, listingIds: found.filter(Boolean) };
  }
);

// Reloads the deal and its cards after an action
const refreshDeal = (sdk, dispatch, transactionId) =>
  sdk.transactions
    .show(
      { id: new UUID(transactionId), include: ['customer', 'provider', 'listing', 'reviews'] },
      { expand: true }
    )
    .then(response => {
      dispatch(addMarketplaceEntities(response));
      dispatch(fetchCurrentUserNotifications());
      return dispatch(fetchDealCardsThunk(response.data.data));
    });

// A deal action on the app's server. The deal is reloaded after it; a failed reload only
// leaves the page as it was.
const dealAction = (type, call) =>
  createAsyncThunk(type, async (params, { dispatch, extra: sdk, rejectWithValue }) => {
    let result;
    try {
      result = await call(params);
    } catch (e) {
      return rejectWithValue(toActionError(e));
    }
    const transactionId = params?.transactionId || result?.transactionId;
    if (transactionId && params?.refresh !== false) {
      await refreshDeal(sdk, dispatch, transactionId).catch(() => null);
    }
    return result;
  });

// { listingId, terms, message, transactionId?, refresh: false } => { transactionId }
export const proposeDealThunk = dealAction('deals/propose', proposeDeal);
// { transactionId, terms, message }
export const counterDealThunk = dealAction('deals/counter', counterDeal);
// { transactionId }
export const acceptDealThunk = dealAction('deals/accept', acceptDeal);
// { transactionId, tracking }
export const markDealSentThunk = dealAction('deals/markSent', markDealSent);
// { transactionId, reason }
export const reportDealProblemThunk = dealAction('deals/reportProblem', reportDealProblem);
// { transactionId } => { cancelled }
export const cancelDealThunk = dealAction('deals/cancel', cancelDeal);
// { transactionId }
export const keepDealThunk = dealAction('deals/keep', keepDeal);
// { transactionId, value: 'vouch' | 'not-vouch' }
export const vouchDealThunk = dealAction('deals/vouch', ({ transactionId, value }) =>
  vouchTransaction({ transactionId, value })
);

/**
 * A transition the member makes themselves: decline, withdraw or confirm what they received.
 *
 * @param {Object} params { transactionId (string), transition }
 */
export const transitionDealThunk = createAsyncThunk(
  'deals/transition',
  async ({ transactionId, transition }, { dispatch, extra: sdk, rejectWithValue }) => {
    try {
      await sdk.transactions.transition(
        { id: new UUID(transactionId), transition, params: {} },
        { expand: true }
      );
    } catch (e) {
      return rejectWithValue({ code: 'deal-failed', transition });
    }
    await refreshDeal(sdk, dispatch, transactionId).catch(() => null);
    return { transactionId, transition };
  }
);

// ================ Slice ================ //

const ACTIONS = {
  [proposeDealThunk.typePrefix]: 'propose',
  [counterDealThunk.typePrefix]: 'counter',
  [acceptDealThunk.typePrefix]: 'accept',
  [markDealSentThunk.typePrefix]: 'markSent',
  [reportDealProblemThunk.typePrefix]: 'reportProblem',
  [cancelDealThunk.typePrefix]: 'cancel',
  [keepDealThunk.typePrefix]: 'keep',
  [vouchDealThunk.typePrefix]: 'vouch',
  [transitionDealThunk.typePrefix]: 'transition',
};
const actionOf = type => ACTIONS[type.replace(/\/(pending|fulfilled|rejected)$/, '')];

const initialState = {
  // [{ id, available }]
  ownCards: [],
  fetchOwnCardsInProgress: false,
  fetchOwnCardsError: null,
  // By user id: [{ id, available }] of another member's cards open to trades
  memberCardsByUserId: {},
  // By transaction id: listing ids of the deal's cards that could be loaded
  cardIdsByTransactionId: {},
  // The deal action running now ('propose', 'accept', ...) and the last one's error
  actionInProgress: null,
  actionError: null,
};

const dealsSlice = createSlice({
  name: 'deals',
  initialState,
  reducers: {
    clearDealActionError: state => {
      state.actionError = null;
    },
  },
  extraReducers: builder => {
    builder
      .addCase(fetchOwnTradeCardsThunk.pending, state => {
        state.fetchOwnCardsInProgress = true;
        state.fetchOwnCardsError = null;
      })
      .addCase(fetchOwnTradeCardsThunk.fulfilled, (state, action) => {
        state.fetchOwnCardsInProgress = false;
        state.ownCards = action.payload;
      })
      .addCase(fetchOwnTradeCardsThunk.rejected, (state, action) => {
        state.fetchOwnCardsInProgress = false;
        state.fetchOwnCardsError = action.payload || null;
      })
      .addCase(fetchMemberTradeCardsThunk.fulfilled, (state, action) => {
        state.memberCardsByUserId[action.payload.userId] = action.payload.cards;
      })
      .addCase(fetchDealCardsThunk.fulfilled, (state, action) => {
        state.cardIdsByTransactionId[action.payload.transactionId] = action.payload.listingIds;
      })
      .addMatcher(
        action => !!actionOf(action.type) && action.type.endsWith('/pending'),
        (state, action) => {
          state.actionInProgress = actionOf(action.type);
          state.actionError = null;
        }
      )
      .addMatcher(
        action => !!actionOf(action.type) && action.type.endsWith('/fulfilled'),
        state => {
          state.actionInProgress = null;
        }
      )
      .addMatcher(
        action => !!actionOf(action.type) && action.type.endsWith('/rejected'),
        (state, action) => {
          state.actionInProgress = null;
          state.actionError = { action: actionOf(action.type), ...(action.payload || {}) };
        }
      );
  },
});

export const { clearDealActionError } = dealsSlice.actions;

export default dealsSlice.reducer;
