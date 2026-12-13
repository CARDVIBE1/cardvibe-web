import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { types as sdkTypes, createImageVariantConfig } from '../util/sdkLoader';
import { storableError } from '../util/errors';
import { isOpenToTrade, tradeErrorCode } from '../util/trades';
import {
  requestTrade,
  acceptTrade,
  requestTradeChanges,
  updateTradeOffer,
  cancelTrade,
  vouchTransaction,
} from '../util/api';
import { addMarketplaceEntities } from './marketplaceData.duck';
import { fetchCurrentUserNotifications } from './user.duck';

/**
 * CardVibe trades: the member's own cards to offer, the other card and the linked transaction of
 * a trade, and the trade actions. Used by the listing page (propose) and the trade page.
 */

const { UUID } = sdkTypes;

// Cards are portrait (3:4)
const imageParams = {
  'fields.image': ['variants.listing-card', 'variants.listing-card-2x'],
  ...createImageVariantConfig('listing-card', 400, 4 / 3),
  ...createImageVariantConfig('listing-card-2x', 800, 4 / 3),
};

const toActionError = e => ({ code: tradeErrorCode(e) });

// Published sale cards open to trades with the card still in stock
const tradeableIds = response => {
  const stockById = new Map(
    (response.data.included || [])
      .filter(e => e.type === 'stock')
      .map(stock => [stock.id.uuid, stock.attributes.quantity])
  );
  return response.data.data
    .filter(listing => {
      const stockRef = listing.relationships?.currentStock?.data;
      const isPublished = !listing.attributes.state || listing.attributes.state === 'published';
      return (
        isOpenToTrade(listing) && isPublished && stockRef && stockById.get(stockRef.id.uuid) > 0
      );
    })
    .map(listing => listing.id);
};

// ================ Async thunks ================ //

/**
 * The current user's cards they can offer in a trade.
 *
 * @returns {Array<UUID>} listing ids (ownListing entities)
 */
export const fetchOwnTradeCardsThunk = createAsyncThunk(
  'trades/fetchOwnCards',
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
      return tradeableIds(response);
    } catch (e) {
      return rejectWithValue(storableError(e));
    }
  }
);

/**
 * Another member's cards open to trades, for the owner asking for a different card.
 *
 * @param {string} userId
 * @returns {Object} { userId, ids } (listing entities)
 */
export const fetchMemberTradeCardsThunk = createAsyncThunk(
  'trades/fetchMemberCards',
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
      return { userId, ids: tradeableIds(response) };
    } catch (e) {
      return rejectWithValue(storableError(e));
    }
  }
);

/**
 * The other card of a trade and, once accepted, the linked transaction (T2).
 *
 * @param {Object} transaction The trade (T1) entity
 * @returns {Object} { tradeId, offeredListingId, returnId } (UUIDs or null)
 */
export const fetchTradeDetailsThunk = createAsyncThunk(
  'trades/fetchDetails',
  async (transaction, { dispatch, extra: sdk, rejectWithValue }) => {
    const { offeredListingId, returnTransactionId } = transaction.attributes.metadata || {};
    const addEntities = response => {
      dispatch(addMarketplaceEntities(response));
      return response.data.data.id;
    };
    try {
      const [offeredId, returnId] = await Promise.all([
        offeredListingId
          ? sdk.listings
              .show({ id: new UUID(offeredListingId), include: ['images'], ...imageParams })
              .then(addEntities)
              // A closed or deleted card: the trade page shows it without details
              .catch(() => null)
          : null,
        returnTransactionId
          ? sdk.transactions
              .show({ id: new UUID(returnTransactionId) }, { expand: true })
              .then(addEntities)
          : null,
      ]);
      return { tradeId: transaction.id.uuid, offeredListingId: offeredId, returnId };
    } catch (e) {
      return rejectWithValue(storableError(e));
    }
  }
);

// Reloads the trade (T1) and its details after an action
const refreshTrade = (sdk, dispatch, tradeId) =>
  sdk.transactions.show({ id: new UUID(tradeId) }, { expand: true }).then(response => {
    dispatch(addMarketplaceEntities(response));
    dispatch(fetchCurrentUserNotifications());
    return dispatch(fetchTradeDetailsThunk(response.data.data));
  });

// A trade action on the app's server. With a tradeId, the trade is reloaded after it; a failed
// reload only leaves the page as it was.
const tradeAction = (type, call) =>
  createAsyncThunk(type, async (params, { dispatch, extra: sdk, rejectWithValue }) => {
    let result;
    try {
      result = await call(params);
    } catch (e) {
      return rejectWithValue(toActionError(e));
    }
    if (params?.tradeId) {
      await refreshTrade(sdk, dispatch, params.tradeId).catch(() => null);
    }
    return result;
  });

// { listingId, offeredListingId, message } => { transactionId }. The listing page opens the trade.
export const requestTradeThunk = tradeAction('trades/request', requestTrade);
// { transactionId, tradeId } => { transactionId, returnTransactionId }
export const acceptTradeThunk = tradeAction('trades/accept', acceptTrade);
// { transactionId, requestedListingId, tradeId }
export const requestTradeChangesThunk = tradeAction('trades/requestChanges', requestTradeChanges);
// { transactionId, offeredListingId, tradeId }
export const updateTradeOfferThunk = tradeAction('trades/updateOffer', updateTradeOffer);
// { transactionId, tradeId } => { cancelled, notVouchRecorded }
export const cancelTradeThunk = tradeAction('trades/cancel', cancelTrade);
// { transactionId, value: 'vouch' | 'not-vouch', tradeId }
export const vouchTradeThunk = tradeAction('trades/vouch', ({ transactionId, value }) =>
  vouchTransaction({ transactionId, value })
);

/**
 * A transition the member makes themselves on either half of the trade: decline, withdraw or
 * mark their card sent.
 *
 * @param {Object} params { transactionId (UUID), transition, tradeId }
 */
export const transitionTradeThunk = createAsyncThunk(
  'trades/transition',
  async ({ transactionId, transition, tradeId }, { dispatch, extra: sdk, rejectWithValue }) => {
    try {
      const response = await sdk.transactions.transition(
        { id: transactionId, transition, params: {} },
        { expand: true }
      );
      dispatch(addMarketplaceEntities(response));
    } catch (e) {
      return rejectWithValue({ code: 'trade-failed', transition });
    }
    await refreshTrade(sdk, dispatch, tradeId).catch(() => null);
    return { transactionId: transactionId.uuid, transition };
  }
);

// ================ Slice ================ //

const ACTIONS = {
  [requestTradeThunk.typePrefix]: 'request',
  [acceptTradeThunk.typePrefix]: 'accept',
  [requestTradeChangesThunk.typePrefix]: 'requestChanges',
  [updateTradeOfferThunk.typePrefix]: 'updateOffer',
  [cancelTradeThunk.typePrefix]: 'cancel',
  [vouchTradeThunk.typePrefix]: 'vouch',
  [transitionTradeThunk.typePrefix]: 'transition',
};
const actionOf = type => ACTIONS[type.replace(/\/(pending|fulfilled|rejected)$/, '')];

const initialState = {
  ownCardIds: [],
  fetchOwnCardsInProgress: false,
  fetchOwnCardsError: null,
  // By user id: listing ids of another member's cards open to trades
  memberCardIdsByUserId: {},
  // By trade id: { offeredListingId, returnId }
  detailsByTradeId: {},
  fetchDetailsError: null,
  // The trade action running now ('request', 'accept', ...) and the last one's error
  actionInProgress: null,
  actionError: null,
};

const tradesSlice = createSlice({
  name: 'trades',
  initialState,
  reducers: {
    clearTradeActionError: state => {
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
        state.ownCardIds = action.payload;
      })
      .addCase(fetchOwnTradeCardsThunk.rejected, (state, action) => {
        state.fetchOwnCardsInProgress = false;
        state.fetchOwnCardsError = action.payload || null;
      })
      .addCase(fetchMemberTradeCardsThunk.fulfilled, (state, action) => {
        state.memberCardIdsByUserId[action.payload.userId] = action.payload.ids;
      })
      .addCase(fetchTradeDetailsThunk.pending, state => {
        state.fetchDetailsError = null;
      })
      .addCase(fetchTradeDetailsThunk.fulfilled, (state, action) => {
        const { tradeId, ...details } = action.payload;
        state.detailsByTradeId[tradeId] = details;
      })
      .addCase(fetchTradeDetailsThunk.rejected, (state, action) => {
        state.fetchDetailsError = action.payload || null;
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

export const { clearTradeActionError } = tradesSlice.actions;

export default tradesSlice.reducer;
