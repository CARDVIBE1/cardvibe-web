const log = require('../../log');
const sharetribe = require('../sharetribe');
const { toUUID, fetchCards, toDeal } = require('./cards');
const { fetchDealAsMember, fetchDeal } = require('./deals');
const { parseTerms, checkTerms, itemsOf } = require('./terms');
const { holdCards, releaseCards } = require('./holds');
const {
  DEAL_PROCESS,
  DEAL_PROCESS_ALIAS,
  CUSTOMER,
  PROVIDER,
  transitions,
  states,
  OPEN_TRANSITIONS,
} = require('./processes');
const errors = require('./errors');

const { DealError } = errors;

/**
 * Offers, replies with new terms and acceptance. Each function gets the member's SDKs from the
 * controller: `sdk` reads as the member, `trustedSdk` runs the privileged transitions.
 */

const MAX_MESSAGE_LENGTH = 2000;

const isPermissionError = e => e?.status === 403;

const sendMessage = async (sdk, transactionId, message) => {
  const content = typeof message === 'string' ? message.trim().slice(0, MAX_MESSAGE_LENGTH) : '';
  if (content) {
    await sdk.messages
      .send({ transactionId: toUUID(transactionId), content })
      .catch(e => log.error(e, 'deal-message-failed', { transactionId }));
  }
};

// The terms as saved on the deal
const savedTerms = (terms, by) => ({ ...terms, by, at: new Date().toISOString() });

// Reads and checks the terms of a deal on `listingId` between these members
const termsFor = async ({ rawTerms, listingId, customerId, providerId, currency }) => {
  const terms = parseTerms(rawTerms, currency);
  const cardsById = await fetchCards(itemsOf(terms).map(i => i.listingId));
  return checkTerms({ terms, listingId, customerId, providerId, cardsById });
};

/**
 * Ends the open deals that ask for more copies of a card than are left. Runs after a deal holds
 * cards. A card appears in the deals of its owner, as provider or as customer.
 *
 * @param {Object} params
 * @param {Array<string>} params.ownerIds the members whose cards were held
 * @param {Array<string>} params.listingIds the cards that were held
 * @param {string} params.exceptTransactionId
 * @returns {Promise<number>} How many deals were ended
 */
const endDealsForCards = async ({ ownerIds, listingIds, exceptTransactionId }) => {
  const found = new Map();
  for (const userId of [...new Set(ownerIds)]) {
    const body = await sharetribe.queryTransactions({
      userId,
      processNames: [DEAL_PROCESS],
      lastTransitions: OPEN_TRANSITIONS,
      perPage: 100,
      include: ['customer', 'provider', 'listing'],
    });
    (body.data || []).map(toDeal).forEach(deal => {
      const involved = itemsOf(deal.metadata.terms).some(i => listingIds.includes(i.listingId));
      if (involved && deal.id !== exceptTransactionId) {
        found.set(deal.id, deal);
      }
    });
  }
  if (found.size === 0) {
    return 0;
  }
  const cardsById = await fetchCards(listingIds);
  let ended = 0;
  for (const deal of found.values()) {
    const tooMany = itemsOf(deal.metadata.terms).some(({ listingId, quantity }) => {
      const card = cardsById.get(listingId);
      return listingIds.includes(listingId) && (!card || quantity > card.availableStock);
    });
    if (!tooMany) {
      continue;
    }
    await sharetribe
      .transitionTransaction({
        transactionId: deal.id,
        transition:
          deal.state === states.COUNTERED
            ? transitions.OPERATOR_DECLINE_COUNTER
            : transitions.OPERATOR_DECLINE,
        params: { metadata: { endedReason: 'card-unavailable' } },
      })
      .then(() => {
        ended += 1;
      })
      .catch(e => log.error(e, 'deal-end-failed', { transactionId: deal.id }));
  }
  return ended;
};

/**
 * The member makes an offer on another member's card: buys it, offers cash, or offers cards
 * (with or without cash). With `transactionId`, the offer goes into the member's conversation
 * about the card.
 *
 * @returns {Promise<Object>} { transactionId }
 */
const propose = async ({
  sdk,
  trustedSdk,
  currentUser,
  listingId,
  terms: rawTerms,
  message,
  transactionId: inquiryId,
}) => {
  const userId = currentUser.id.uuid;
  const [card] = [...(await fetchCards([listingId])).values()];
  if (!card || !card.isPublished) {
    throw new DealError(errors.CARD_UNAVAILABLE, 409, { listingId });
  }
  if (card.authorId === userId) {
    throw new DealError(errors.OWN_LISTING, 400);
  }
  const terms = await termsFor({
    rawTerms,
    listingId,
    customerId: userId,
    providerId: card.authorId,
    currency: card.price?.currency,
  });

  const existing = await sharetribe.queryTransactions({
    listingId,
    customerId: userId,
    processNames: [DEAL_PROCESS],
    lastTransitions: OPEN_TRANSITIONS,
    perPage: 1,
  });
  if ((existing.data || []).length > 0) {
    throw new DealError(errors.ALREADY_OPEN, 409, { transactionId: existing.data[0].id.uuid });
  }

  const metadata = { terms: savedTerms(terms, CUSTOMER) };
  let transactionId;
  try {
    if (inquiryId) {
      const { deal, role } = await fetchDealAsMember(sdk, inquiryId, userId);
      if (role !== CUSTOMER || deal.state !== states.INQUIRY || deal.listingId !== listingId) {
        throw new DealError(errors.WRONG_STATE, 409);
      }
      await trustedSdk.transactions.transition({
        id: toUUID(inquiryId),
        transition: transitions.PROPOSE_AFTER_INQUIRY,
        params: { metadata },
      });
      transactionId = inquiryId;
    } else {
      const response = await trustedSdk.transactions.initiate({
        processAlias: DEAL_PROCESS_ALIAS,
        transition: transitions.PROPOSE,
        params: { listingId: toUUID(listingId), metadata },
      });
      transactionId = response.data.data.id.uuid;
    }
  } catch (e) {
    if (isPermissionError(e)) {
      throw new DealError(errors.NO_PERMISSION, 403);
    }
    throw e;
  }
  await sendMessage(sdk, transactionId, message);
  return { transactionId };
};

// Whose turn it is: the provider answers a proposal, the customer answers new terms
const TURN = { [states.PROPOSED]: PROVIDER, [states.COUNTERED]: CUSTOMER };

const fetchDealForTurn = async (sdk, transactionId, userId) => {
  const { deal, role } = await fetchDealAsMember(sdk, transactionId, userId);
  if (deal.processName !== DEAL_PROCESS || !TURN[deal.state]) {
    throw new DealError(errors.WRONG_STATE, 409);
  }
  if (TURN[deal.state] !== role) {
    throw new DealError(errors.NOT_ALLOWED, 403);
  }
  return { deal, role };
};

/**
 * The member whose turn it is replies with new terms.
 *
 * @returns {Promise<Object>} { transactionId }
 */
const counter = async ({
  sdk,
  trustedSdk,
  currentUser,
  transactionId,
  terms: rawTerms,
  message,
}) => {
  const { deal, role } = await fetchDealForTurn(sdk, transactionId, currentUser.id.uuid);
  const mainCard = (await fetchCards([deal.listingId])).get(deal.listingId);
  const currency = mainCard?.price?.currency;
  const terms = await termsFor({
    rawTerms,
    listingId: deal.listingId,
    customerId: deal.customerId,
    providerId: deal.providerId,
    currency,
  });
  await trustedSdk.transactions.transition({
    id: toUUID(deal.id),
    transition:
      role === PROVIDER ? transitions.COUNTER_BY_PROVIDER : transitions.COUNTER_BY_CUSTOMER,
    params: { metadata: { terms: savedTerms(terms, role) } },
  });
  await sendMessage(sdk, deal.id, message);
  return { transactionId: deal.id };
};

// Ends a deal whose cards are no longer available, so nobody waits on it
const endUnavailableDeal = deal =>
  sharetribe
    .transitionTransaction({
      transactionId: deal.id,
      transition:
        deal.state === states.COUNTERED
          ? transitions.OPERATOR_DECLINE_COUNTER
          : transitions.OPERATOR_DECLINE,
      params: { metadata: { endedReason: 'card-unavailable' } },
    })
    .catch(e => log.error(e, 'deal-end-failed', { transactionId: deal.id }));

/**
 * The member whose turn it is accepts the latest terms. The cards are checked and held first;
 * if one is gone, the deal ends. Then other open deals that can no longer be met end too.
 *
 * @returns {Promise<Object>} { transactionId }
 */
const accept = async ({ sdk, trustedSdk, currentUser, transactionId }) => {
  const { deal, role } = await fetchDealForTurn(sdk, transactionId, currentUser.id.uuid);
  const terms = deal.metadata.terms;
  const items = itemsOf(terms);
  if (!terms || items.length === 0) {
    throw new DealError(errors.WRONG_STATE, 409);
  }

  try {
    const cardsById = await fetchCards(items.map(i => i.listingId));
    checkTerms({
      terms,
      listingId: deal.listingId,
      customerId: deal.customerId,
      providerId: deal.providerId,
      cardsById,
    });
    await holdCards(items);
  } catch (e) {
    if (e instanceof DealError && e.code === errors.CARD_UNAVAILABLE) {
      await endUnavailableDeal(deal);
    }
    throw e;
  }

  try {
    await trustedSdk.transactions.transition({
      id: toUUID(deal.id),
      transition: role === PROVIDER ? transitions.ACCEPT : transitions.ACCEPT_COUNTER,
      params: { metadata: { acceptedAt: new Date().toISOString(), heldItems: items } },
    });
  } catch (e) {
    await releaseCards(items).catch(releaseError =>
      log.error(releaseError, 'deal-accept-rollback-failed', { transactionId: deal.id })
    );
    // The deal moved on (expired, withdrawn) between reading and accepting
    if (e?.status === 409) {
      throw new DealError(errors.WRONG_STATE, 409);
    }
    throw e;
  }

  await endDealsForCards({
    ownerIds: [deal.customerId, deal.providerId],
    listingIds: items.map(i => i.listingId),
    exceptTransactionId: deal.id,
  }).catch(e => log.error(e, 'deal-end-others-failed', { transactionId: deal.id }));

  return { transactionId: deal.id };
};

module.exports = { propose, counter, accept, endDealsForCards, fetchDeal };
