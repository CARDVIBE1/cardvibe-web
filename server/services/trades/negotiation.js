const log = require('../../log');
const sharetribe = require('../sharetribe');
const { toUUID, toTradeListing, isTradeable, toTradeTransaction } = require('./entities');
const { TRADE_PROCESS, TRADE_PROCESS_ALIAS, transitions, states } = require('./processes');
const errors = require('./errors');

const { TradeError } = errors;

/**
 * Proposing, negotiating and accepting trades. Each function gets the member's SDKs from the
 * controller: `sdk` reads as the member, `trustedSdk` runs the privileged transitions.
 */

const OPEN_TRANSITIONS = [
  transitions.REQUEST_TRADE,
  transitions.UPDATE_OFFER,
  transitions.REQUEST_CHANGES,
];

const fetchListing = async (sdk, listingId) => {
  try {
    const response = await sdk.listings.show({
      id: toUUID(listingId),
      include: ['author', 'currentStock'],
    });
    return toTradeListing(response.data);
  } catch (e) {
    if (e?.status === 404) {
      return null;
    }
    throw e;
  }
};

const fetchTrade = async (sdk, transactionId) => {
  try {
    const response = await sdk.transactions.show({
      id: toUUID(transactionId),
      include: ['customer', 'provider', 'listing'],
    });
    const trade = toTradeTransaction(response.data.data);
    return trade.processName === TRADE_PROCESS ? trade : null;
  } catch (e) {
    if (e?.status === 404 || e?.status === 403) {
      return null;
    }
    throw e;
  }
};

/**
 * The trade's T1, if the member has the given role in it and it's in one of the given states.
 */
const fetchTradeAs = async (sdk, { transactionId, userId, role, inStates }) => {
  const trade = await fetchTrade(sdk, transactionId);
  if (!trade || (trade.customerId !== userId && trade.providerId !== userId)) {
    throw new TradeError(errors.NOT_FOUND, 404);
  }
  // T2 (the return of the offered card) is never negotiated
  if (trade.metadata.tradeTransactionId) {
    throw new TradeError(errors.WRONG_STATE, 409);
  }
  if ((role === 'customer' ? trade.customerId : trade.providerId) !== userId) {
    throw new TradeError(errors.NOT_ALLOWED, 403);
  }
  if (!inStates.includes(trade.state)) {
    throw new TradeError(errors.WRONG_STATE, 409);
  }
  return trade;
};

// One of the member's cards that is open to trades and still available
const assertOfferable = async (sdk, listingId, ownerId) => {
  const listing = listingId ? await fetchListing(sdk, listingId) : null;
  if (!isTradeable(listing) || listing.authorId !== ownerId) {
    throw new TradeError(errors.OFFER_INVALID, 409);
  }
  return listing;
};

// Sharetribe answers 409 mentioning stock when a card is already held
const isStockConflict = e =>
  e?.status === 409 &&
  JSON.stringify(e?.data?.errors || [])
    .toLowerCase()
    .includes('stock');

const isPermissionError = e => e?.status === 403;

/**
 * Ends the open proposals that involve the given cards, other than `exceptTransactionId`: those
 * asking for one of them, and those offering one of them. Runs after a trade is accepted.
 *
 * @param {Object} params
 * @param {Array<Object>} params.cards [{ listingId, ownerId }]
 * @param {string} params.exceptTransactionId
 * @returns {Promise<number>} How many proposals were ended
 */
const endProposalsForCards = async ({ cards, exceptTransactionId }) => {
  const cardIds = cards.map(c => c.listingId);
  const queries = [
    ...cards.map(c => ({ listingId: c.listingId })),
    // Proposals offering a card are made by its owner
    ...cards.map(c => ({ customerId: c.ownerId })),
  ];
  const found = new Map();
  for (const query of queries) {
    const body = await sharetribe.queryTransactions({
      ...query,
      processNames: [TRADE_PROCESS],
      lastTransitions: OPEN_TRANSITIONS,
      include: ['listing'],
      perPage: 100,
    });
    for (const tx of body.data || []) {
      const trade = toTradeTransaction(tx);
      const involved =
        cardIds.includes(trade.listingId) || cardIds.includes(trade.metadata.offeredListingId);
      if (involved && trade.id !== exceptTransactionId) {
        found.set(trade.id, trade);
      }
    }
  }
  for (const trade of found.values()) {
    await sharetribe
      .transitionTransaction({
        transactionId: trade.id,
        transition:
          trade.state === states.CHANGES_REQUESTED
            ? transitions.OPERATOR_DECLINE_AFTER_CHANGES_REQUESTED
            : transitions.OPERATOR_DECLINE,
        params: { metadata: { endedReason: 'card-unavailable' } },
      })
      .catch(e => log.error(e, 'trade-end-proposal-failed', { transactionId: trade.id }));
  }
  return found.size;
};

/**
 * The requester offers one of their cards for another member's card.
 *
 * @returns {Promise<Object>} { transactionId }
 */
const requestTrade = async ({
  sdk,
  trustedSdk,
  currentUser,
  listingId,
  offeredListingId,
  message,
}) => {
  const userId = currentUser.id.uuid;
  const wanted = await fetchListing(sdk, listingId);
  if (!isTradeable(wanted)) {
    throw new TradeError(errors.LISTING_UNAVAILABLE, 409);
  }
  if (wanted.authorId === userId) {
    throw new TradeError(errors.OWN_LISTING, 400);
  }
  const offered = await assertOfferable(sdk, offeredListingId, userId);

  const existing = await sharetribe.queryTransactions({
    listingId: wanted.id,
    customerId: userId,
    processNames: [TRADE_PROCESS],
    lastTransitions: OPEN_TRANSITIONS,
    perPage: 1,
  });
  if ((existing.data || []).length > 0) {
    throw new TradeError(errors.ALREADY_PROPOSED, 409, {
      transactionId: existing.data[0].id.uuid,
    });
  }

  let transactionId;
  try {
    const response = await trustedSdk.transactions.initiate({
      processAlias: TRADE_PROCESS_ALIAS,
      transition: transitions.REQUEST_TRADE,
      params: {
        listingId: toUUID(wanted.id),
        metadata: { offeredListingId: offered.id, requestedListingId: null },
      },
    });
    transactionId = response.data.data.id.uuid;
  } catch (e) {
    if (isPermissionError(e)) {
      throw new TradeError(errors.NO_PERMISSION, 403);
    }
    throw e;
  }

  const content = typeof message === 'string' ? message.trim().slice(0, 2000) : '';
  if (content) {
    await sdk.messages
      .send({ transactionId: toUUID(transactionId), content })
      .catch(e => log.error(e, 'trade-request-message-failed', { transactionId }));
  }
  return { transactionId };
};

/**
 * The owner asks the requester for a different card, optionally naming one of theirs.
 *
 * @returns {Promise<Object>} { transactionId }
 */
const requestChanges = async ({
  sdk,
  trustedSdk,
  currentUser,
  transactionId,
  requestedListingId,
}) => {
  const trade = await fetchTradeAs(sdk, {
    transactionId,
    userId: currentUser.id.uuid,
    role: 'provider',
    inStates: [states.REQUESTED],
  });
  if (requestedListingId) {
    await assertOfferable(sdk, requestedListingId, trade.customerId);
  }
  await trustedSdk.transactions.transition({
    id: toUUID(trade.id),
    transition: transitions.REQUEST_CHANGES,
    params: { metadata: { requestedListingId: requestedListingId || null } },
  });
  return { transactionId: trade.id };
};

/**
 * The requester offers another of their cards after the owner asked for a different one.
 *
 * @returns {Promise<Object>} { transactionId }
 */
const updateOffer = async ({ sdk, trustedSdk, currentUser, transactionId, offeredListingId }) => {
  const userId = currentUser.id.uuid;
  const trade = await fetchTradeAs(sdk, {
    transactionId,
    userId,
    role: 'customer',
    inStates: [states.CHANGES_REQUESTED],
  });
  await assertOfferable(sdk, offeredListingId, userId);
  await trustedSdk.transactions.transition({
    id: toUUID(trade.id),
    transition: transitions.UPDATE_OFFER,
    params: { metadata: { offeredListingId, requestedListingId: null } },
  });
  return { transactionId: trade.id };
};

/**
 * The owner accepts. The server first starts T2 on the offered card with the owner's token, which
 * holds that card; then it accepts T1, which holds the owner's card. If accepting fails, T2 is
 * cancelled so the offered card is free again. Finally other open proposals for either card end.
 *
 * @returns {Promise<Object>} { transactionId, returnTransactionId }
 */
const acceptTrade = async ({ sdk, trustedSdk, currentUser, transactionId }) => {
  const trade = await fetchTradeAs(sdk, {
    transactionId,
    userId: currentUser.id.uuid,
    role: 'provider',
    inStates: [states.REQUESTED],
  });
  const { offeredListingId } = trade.metadata;
  const offered = offeredListingId ? await fetchListing(sdk, offeredListingId) : null;
  if (!isTradeable(offered) || offered.authorId !== trade.customerId) {
    await endProposalsForCards({
      cards: [{ listingId: offeredListingId, ownerId: trade.customerId }],
      exceptTransactionId: null,
    }).catch(e => log.error(e, 'trade-end-proposals-failed', { transactionId }));
    throw new TradeError(errors.OFFER_INVALID, 409);
  }

  let returnTransactionId;
  try {
    const response = await trustedSdk.transactions.initiate({
      processAlias: TRADE_PROCESS_ALIAS,
      transition: transitions.INITIATE_RETURN,
      params: {
        listingId: toUUID(offeredListingId),
        stockReservationQuantity: 1,
        metadata: { tradeTransactionId: trade.id },
      },
    });
    returnTransactionId = response.data.data.id.uuid;
  } catch (e) {
    if (isStockConflict(e)) {
      throw new TradeError(errors.OFFER_INVALID, 409);
    }
    if (isPermissionError(e)) {
      throw new TradeError(errors.NO_PERMISSION, 403);
    }
    throw e;
  }

  try {
    await trustedSdk.transactions.transition({
      id: toUUID(trade.id),
      transition: transitions.ACCEPT,
      params: {
        stockReservationQuantity: 1,
        metadata: { returnTransactionId, acceptedAt: new Date().toISOString() },
      },
    });
  } catch (e) {
    await sharetribe
      .transitionTransaction({
        transactionId: returnTransactionId,
        transition: transitions.OPERATOR_CANCEL,
        params: { metadata: { endedReason: 'accept-failed' } },
      })
      .catch(cancelError => log.error(cancelError, 'trade-accept-rollback-failed'));
    if (isStockConflict(e)) {
      throw new TradeError(errors.LISTING_UNAVAILABLE, 409);
    }
    throw e;
  }

  await endProposalsForCards({
    cards: [
      { listingId: trade.listingId, ownerId: trade.providerId },
      { listingId: offeredListingId, ownerId: trade.customerId },
    ],
    exceptTransactionId: trade.id,
  }).catch(e => log.error(e, 'trade-end-proposals-failed', { transactionId }));

  return { transactionId: trade.id, returnTransactionId };
};

module.exports = { requestTrade, requestChanges, updateOffer, acceptTrade, endProposalsForCards };
