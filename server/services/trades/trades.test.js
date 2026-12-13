jest.mock('../sharetribe');
jest.mock('../../log');

const sharetribe = require('../sharetribe');
const { requestTrade, requestChanges, updateOffer, acceptTrade } = require('./negotiation');
const { cancelTrade } = require('./cancel');
const { isServerOnlyTradeTransition } = require('./index');

const OWNER = '00000000-0000-0000-0000-0000000000a0';
const REQUESTER = '00000000-0000-0000-0000-0000000000b0';
const WANTED = '00000000-0000-0000-0000-0000000000c1';
const OFFERED = '00000000-0000-0000-0000-0000000000c2';
const OTHER_CARD = '00000000-0000-0000-0000-0000000000c3';
const T1 = '00000000-0000-0000-0000-0000000000d1';
const T2 = '00000000-0000-0000-0000-0000000000d2';
const DAY = 24 * 60 * 60 * 1000;

const ref = (type, uuid) => ({ data: { id: { uuid }, type } });
const listingDoc = ({
  id,
  authorId,
  openToTrade = true,
  stock = 1,
  state = 'published',
  listingType = 'sale',
}) => ({
  data: {
    id: { uuid: id },
    type: 'listing',
    attributes: { title: 'Card', state, publicData: { listingType, open_to_trade: openToTrade } },
    relationships: { author: ref('user', authorId), currentStock: ref('stock', `stock-${id}`) },
  },
  included: [{ id: { uuid: `stock-${id}` }, type: 'stock', attributes: { quantity: stock } }],
});
const tradeTx = ({
  id = T1,
  listingId = WANTED,
  customerId = REQUESTER,
  providerId = OWNER,
  lastTransition,
  metadata = {},
}) => ({
  id: { uuid: id },
  type: 'transaction',
  attributes: { processName: 'cardvibe-trade', lastTransition, metadata },
  relationships: {
    customer: ref('user', customerId),
    provider: ref('user', providerId),
    listing: ref('listing', listingId),
  },
});

const member = uuid => ({ id: { uuid } });

const makeSdks = ({ listings = {}, transaction } = {}) => ({
  sdk: {
    listings: {
      show: jest.fn(({ id }) =>
        listings[id.uuid]
          ? Promise.resolve({ data: listings[id.uuid] })
          : Promise.reject({ status: 404 })
      ),
    },
    transactions: { show: jest.fn(() => Promise.resolve({ data: { data: transaction } })) },
    messages: { send: jest.fn().mockResolvedValue({}) },
  },
  trustedSdk: {
    transactions: {
      initiate: jest.fn().mockResolvedValue({ data: { data: { id: { uuid: T2 } } } }),
      transition: jest.fn().mockResolvedValue({}),
    },
  },
});

const cards = {
  [WANTED]: listingDoc({ id: WANTED, authorId: OWNER }),
  [OFFERED]: listingDoc({ id: OFFERED, authorId: REQUESTER }),
};

beforeEach(() => {
  jest.resetAllMocks();
  sharetribe.queryTransactions.mockResolvedValue({ data: [], meta: { totalPages: 1 } });
  sharetribe.transitionTransaction.mockResolvedValue({});
  sharetribe.updateUserMetadata.mockResolvedValue({});
});

describe('requestTrade', () => {
  it('starts T1 with the offered card in the metadata and sends the message', async () => {
    const { sdk, trustedSdk } = makeSdks({ listings: cards });
    trustedSdk.transactions.initiate.mockResolvedValue({ data: { data: { id: { uuid: T1 } } } });
    const result = await requestTrade({
      sdk,
      trustedSdk,
      currentUser: member(REQUESTER),
      listingId: WANTED,
      offeredListingId: OFFERED,
      message: '  Hi!  ',
    });
    expect(result).toEqual({ transactionId: T1 });
    const [args] = trustedSdk.transactions.initiate.mock.calls[0];
    expect(args.processAlias).toBe('cardvibe-trade/release-1');
    expect(args.transition).toBe('transition/request-trade');
    expect(args.params.metadata).toEqual({ offeredListingId: OFFERED, requestedListingId: null });
    expect(sdk.messages.send.mock.calls[0][0].content).toBe('Hi!');
  });

  it('refuses cards that are not open to trades, sold out or held', async () => {
    for (const wanted of [
      listingDoc({ id: WANTED, authorId: OWNER, openToTrade: false }),
      listingDoc({ id: WANTED, authorId: OWNER, stock: 0 }),
      listingDoc({ id: WANTED, authorId: OWNER, state: 'closed' }),
      listingDoc({ id: WANTED, authorId: OWNER, listingType: 'auction' }),
    ]) {
      const { sdk, trustedSdk } = makeSdks({ listings: { ...cards, [WANTED]: wanted } });
      await expect(
        requestTrade({
          sdk,
          trustedSdk,
          currentUser: member(REQUESTER),
          listingId: WANTED,
          offeredListingId: OFFERED,
        })
      ).rejects.toMatchObject({ code: 'trade-listing-unavailable' });
    }
  });

  it('refuses the member own card and cards of others as the offer', async () => {
    const { sdk, trustedSdk } = makeSdks({ listings: cards });
    await expect(
      requestTrade({
        sdk,
        trustedSdk,
        currentUser: member(OWNER),
        listingId: WANTED,
        offeredListingId: OFFERED,
      })
    ).rejects.toMatchObject({ code: 'trade-own-listing' });
    const stranger = '00000000-0000-0000-0000-0000000000e0';
    await expect(
      requestTrade({
        sdk,
        trustedSdk,
        currentUser: member(stranger),
        listingId: WANTED,
        offeredListingId: OFFERED,
      })
    ).rejects.toMatchObject({ code: 'trade-offer-invalid' });
    const closedOffer = makeSdks({
      listings: {
        ...cards,
        [OFFERED]: listingDoc({ id: OFFERED, authorId: REQUESTER, openToTrade: false }),
      },
    });
    await expect(
      requestTrade({
        ...closedOffer,
        currentUser: member(REQUESTER),
        listingId: WANTED,
        offeredListingId: OFFERED,
      })
    ).rejects.toMatchObject({ code: 'trade-offer-invalid' });
  });

  it('refuses a second open proposal for the same card', async () => {
    const { sdk, trustedSdk } = makeSdks({ listings: cards });
    sharetribe.queryTransactions.mockResolvedValue({
      data: [tradeTx({ lastTransition: 'transition/request-trade' })],
    });
    await expect(
      requestTrade({
        sdk,
        trustedSdk,
        currentUser: member(REQUESTER),
        listingId: WANTED,
        offeredListingId: OFFERED,
      })
    ).rejects.toMatchObject({ code: 'trade-already-proposed', details: { transactionId: T1 } });
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('maps a missing transaction permission', async () => {
    const { sdk, trustedSdk } = makeSdks({ listings: cards });
    trustedSdk.transactions.initiate.mockRejectedValue({ status: 403 });
    await expect(
      requestTrade({
        sdk,
        trustedSdk,
        currentUser: member(REQUESTER),
        listingId: WANTED,
        offeredListingId: OFFERED,
      })
    ).rejects.toMatchObject({ code: 'trade-no-permission', status: 403 });
  });
});

describe('negotiation', () => {
  it('lets only the owner ask for changes on an open proposal', async () => {
    const transaction = tradeTx({
      lastTransition: 'transition/request-trade',
      metadata: { offeredListingId: OFFERED },
    });
    const { sdk, trustedSdk } = makeSdks({ listings: cards, transaction });
    await expect(
      requestChanges({ sdk, trustedSdk, currentUser: member(REQUESTER), transactionId: T1 })
    ).rejects.toMatchObject({ code: 'trade-not-allowed' });
    await requestChanges({ sdk, trustedSdk, currentUser: member(OWNER), transactionId: T1 });
    expect(trustedSdk.transactions.transition.mock.calls[0][0]).toMatchObject({
      transition: 'transition/request-changes',
      params: { metadata: { requestedListingId: null } },
    });
  });

  it('lets the requester offer another card after changes were asked', async () => {
    const transaction = tradeTx({
      lastTransition: 'transition/request-changes',
      metadata: { offeredListingId: OFFERED },
    });
    const listings = {
      ...cards,
      [OTHER_CARD]: listingDoc({ id: OTHER_CARD, authorId: REQUESTER }),
    };
    const { sdk, trustedSdk } = makeSdks({ listings, transaction });
    await updateOffer({
      sdk,
      trustedSdk,
      currentUser: member(REQUESTER),
      transactionId: T1,
      offeredListingId: OTHER_CARD,
    });
    expect(trustedSdk.transactions.transition.mock.calls[0][0]).toMatchObject({
      transition: 'transition/update-offer',
      params: { metadata: { offeredListingId: OTHER_CARD, requestedListingId: null } },
    });
  });

  it('refuses steps in the wrong state', async () => {
    const transaction = tradeTx({
      lastTransition: 'transition/accept',
      metadata: { offeredListingId: OFFERED },
    });
    const { sdk, trustedSdk } = makeSdks({ listings: cards, transaction });
    await expect(
      acceptTrade({ sdk, trustedSdk, currentUser: member(OWNER), transactionId: T1 })
    ).rejects.toMatchObject({ code: 'trade-wrong-state' });
  });
});

describe('acceptTrade', () => {
  const open = tradeTx({
    lastTransition: 'transition/request-trade',
    metadata: { offeredListingId: OFFERED },
  });

  it('holds the offered card (T2) then the wanted card (T1) and ends other proposals', async () => {
    const { sdk, trustedSdk } = makeSdks({ listings: cards, transaction: open });
    const otherProposal = tradeTx({
      id: '00000000-0000-0000-0000-0000000000d9',
      lastTransition: 'transition/request-changes',
      customerId: '00000000-0000-0000-0000-0000000000e0',
    });
    sharetribe.queryTransactions.mockImplementation(params =>
      Promise.resolve({ data: params.listingId === WANTED ? [open, otherProposal] : [] })
    );

    const result = await acceptTrade({
      sdk,
      trustedSdk,
      currentUser: member(OWNER),
      transactionId: T1,
    });

    expect(result).toEqual({ transactionId: T1, returnTransactionId: T2 });
    const [initiate] = trustedSdk.transactions.initiate.mock.calls[0];
    expect(initiate).toMatchObject({
      transition: 'transition/initiate-return',
      params: { stockReservationQuantity: 1, metadata: { tradeTransactionId: T1 } },
    });
    expect(initiate.params.listingId.uuid).toBe(OFFERED);
    const [accept] = trustedSdk.transactions.transition.mock.calls[0];
    expect(accept.transition).toBe('transition/accept');
    expect(accept.params.stockReservationQuantity).toBe(1);
    expect(accept.params.metadata.returnTransactionId).toBe(T2);
    expect(sharetribe.transitionTransaction).toHaveBeenCalledTimes(1);
    expect(sharetribe.transitionTransaction.mock.calls[0][0]).toMatchObject({
      transactionId: otherProposal.id.uuid,
      transition: 'transition/operator-decline-after-changes-requested',
    });
  });

  it('frees the offered card again when the wanted card is already held', async () => {
    const { sdk, trustedSdk } = makeSdks({ listings: cards, transaction: open });
    trustedSdk.transactions.transition.mockRejectedValue({
      status: 409,
      data: {
        errors: [{ code: 'transaction-stock-reservation-not-found', title: 'insufficient stock' }],
      },
    });
    await expect(
      acceptTrade({ sdk, trustedSdk, currentUser: member(OWNER), transactionId: T1 })
    ).rejects.toMatchObject({ code: 'trade-listing-unavailable' });
    expect(sharetribe.transitionTransaction.mock.calls[0][0]).toMatchObject({
      transactionId: T2,
      transition: 'transition/operator-cancel',
    });
  });

  it('ends the proposal when the offered card was sold meanwhile', async () => {
    const listings = {
      ...cards,
      [OFFERED]: listingDoc({ id: OFFERED, authorId: REQUESTER, stock: 0 }),
    };
    const { sdk, trustedSdk } = makeSdks({ listings, transaction: open });
    sharetribe.queryTransactions.mockImplementation(params =>
      Promise.resolve({ data: params.customerId === REQUESTER ? [open] : [] })
    );
    await expect(
      acceptTrade({ sdk, trustedSdk, currentUser: member(OWNER), transactionId: T1 })
    ).rejects.toMatchObject({ code: 'trade-offer-invalid' });
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
    expect(sharetribe.transitionTransaction.mock.calls[0][0]).toMatchObject({
      transactionId: T1,
      transition: 'transition/operator-decline',
    });
  });
});

describe('cancelTrade', () => {
  const acceptedAt = '2026-12-01T00:00:00.000Z';
  const t1 = last =>
    tradeTx({
      lastTransition: last,
      metadata: { offeredListingId: OFFERED, returnTransactionId: T2, acceptedAt },
    });
  const t2 = last =>
    tradeTx({
      id: T2,
      listingId: OFFERED,
      customerId: OWNER,
      providerId: REQUESTER,
      lastTransition: last,
      metadata: { tradeTransactionId: T1 },
    });
  const setUp = (t1Last, t2Last) =>
    sharetribe.showTransaction.mockImplementation(id =>
      Promise.resolve({ data: id === T1 ? t1(t1Last) : t2(t2Last) })
    );
  const later = new Date(Date.parse(acceptedAt) + 7 * DAY + 1000);

  it('waits 7 days after acceptance', async () => {
    setUp('transition/accept', 'transition/initiate-return');
    await expect(
      cancelTrade({
        currentUser: member(OWNER),
        transactionId: T1,
        now: new Date(Date.parse(acceptedAt) + 6 * DAY),
      })
    ).rejects.toMatchObject({
      code: 'trade-cancel-not-yet',
      details: { cancelAvailableAt: '2026-12-08T00:00:00.000Z' },
    });
  });

  it('cancels both cards when neither was sent, without a vouch', async () => {
    setUp('transition/accept', 'transition/initiate-return');
    const result = await cancelTrade({
      currentUser: member(REQUESTER),
      transactionId: T2,
      now: later,
    });
    expect(result).toEqual({ cancelled: [T1, T2], notVouchRecorded: false });
    for (const [call] of sharetribe.transitionTransaction.mock.calls) {
      expect(call.transition).toBe('transition/operator-cancel');
      expect(call.params.metadata.vouchByCustomer).toBeUndefined();
    }
    expect(sharetribe.updateUserMetadata).not.toHaveBeenCalled();
  });

  it('records a not vouch against the member who did not send, and keeps the sent card on its way', async () => {
    // The owner sent their card (T1); the requester didn't send theirs (T2)
    setUp('transition/mark-sent', 'transition/initiate-return');
    sharetribe.queryTransactions.mockResolvedValue({ data: [], meta: { totalPages: 1 } });
    const result = await cancelTrade({ currentUser: member(OWNER), transactionId: T1, now: later });

    expect(result).toEqual({ cancelled: [T2], notVouchRecorded: true });
    expect(sharetribe.transitionTransaction).toHaveBeenCalledTimes(1);
    expect(sharetribe.transitionTransaction.mock.calls[0][0]).toMatchObject({
      transactionId: T2,
      transition: 'transition/operator-cancel',
      params: { metadata: { vouchByCustomer: 'not-vouch', cancelledBy: OWNER } },
    });
    expect(sharetribe.updateUserMetadata.mock.calls[0][0]).toBe(REQUESTER);
  });

  it('refuses once the other member has sent their card', async () => {
    setUp('transition/mark-sent', 'transition/initiate-return');
    await expect(
      cancelTrade({ currentUser: member(REQUESTER), transactionId: T1, now: later })
    ).rejects.toMatchObject({ code: 'trade-other-card-sent' });
    expect(sharetribe.transitionTransaction).not.toHaveBeenCalled();
  });

  it('says the other card was sent, not "wait", before the 7 days are up', async () => {
    setUp('transition/mark-sent', 'transition/mark-sent');
    await expect(
      cancelTrade({
        currentUser: member(OWNER),
        transactionId: T1,
        now: new Date(Date.parse(acceptedAt) + DAY),
      })
    ).rejects.toMatchObject({ code: 'trade-other-card-sent' });
  });

  it('refuses strangers and ended trades', async () => {
    setUp('transition/accept', 'transition/initiate-return');
    await expect(
      cancelTrade({
        currentUser: member('00000000-0000-0000-0000-0000000000e0'),
        transactionId: T1,
        now: later,
      })
    ).rejects.toMatchObject({ code: 'trade-not-found' });
    setUp('transition/accept', 'transition/operator-cancel');
    await expect(
      cancelTrade({ currentUser: member(OWNER), transactionId: T1, now: later })
    ).rejects.toMatchObject({ code: 'trade-wrong-state' });
  });
});

describe('server-only transitions', () => {
  it('covers the privileged trade transitions', () => {
    expect(isServerOnlyTradeTransition('transition/accept')).toBe(true);
    expect(isServerOnlyTradeTransition('transition/vouch')).toBe(true);
    expect(isServerOnlyTradeTransition('transition/mark-sent')).toBe(false);
  });
});
