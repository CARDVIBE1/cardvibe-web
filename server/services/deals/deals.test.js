jest.mock('../sharetribe');
jest.mock('../../log');

const { types } = require('sharetribe-flex-sdk');
const sharetribe = require('../sharetribe');
const { parseTerms, checkTerms } = require('./terms');
const { holdCards } = require('./holds');
const { propose, counter, accept } = require('./negotiation');
const { markSent, reportProblem, cancelDeal } = require('./completion');
const { releaseCancelledDeals } = require('./jobs');

const { UUID, Money } = types;

const SELLER = '00000000-0000-4000-8000-00000000000a';
const BUYER = '00000000-0000-4000-8000-00000000000b';
const CARD = '00000000-0000-4000-8000-000000000001';
const CARD_2 = '00000000-0000-4000-8000-000000000002';
const BUYER_CARD = '00000000-0000-4000-8000-000000000003';
const DEAL = '00000000-0000-4000-8000-0000000000d1';

// ---------------- Fake marketplace ----------------

let listings;
const listing = (id, { author = SELLER, mode = 'both', stock = 1, state = 'published' } = {}) => {
  listings[id] = { id, author, mode, stock, state };
};
const listingBody = id => {
  const l = listings[id];
  if (!l) {
    return null;
  }
  const stockRef = l.stock == null ? null : { id: new UUID(`${id.slice(0, -1)}f`), type: 'stock' };
  return {
    data: {
      id: new UUID(id),
      type: 'listing',
      attributes: {
        title: `Card ${id.slice(-1)}`,
        state: l.state,
        price: new Money(8000, 'AUD'),
        publicData: { listingType: 'sale', deal_mode: l.mode },
      },
      relationships: {
        author: { data: { id: new UUID(l.author), type: 'user' } },
        currentStock: { data: stockRef },
      },
    },
    included: stockRef
      ? [{ id: stockRef.id, type: 'stock', attributes: { quantity: l.stock } }]
      : [],
  };
};

const dealTx = ({
  lastTransition = 'transition/propose',
  metadata = {},
  customer = BUYER,
} = {}) => ({
  id: new UUID(DEAL),
  type: 'transaction',
  attributes: { processName: 'cardvibe-deal', lastTransition, metadata },
  relationships: {
    customer: { data: { id: new UUID(customer), type: 'user' } },
    provider: { data: { id: new UUID(SELLER), type: 'user' } },
    listing: { data: { id: new UUID(CARD), type: 'listing' } },
  },
});

const user = id => ({ id: { uuid: id } });
let memberTx;
let sdk;
let trustedSdk;

beforeEach(() => {
  jest.resetAllMocks();
  listings = {};
  listing(CARD);
  listing(CARD_2);
  listing(BUYER_CARD, { author: BUYER });
  memberTx = dealTx();
  sharetribe.showListing.mockImplementation(async id => listingBody(id.uuid || id));
  sharetribe.compareAndSetStock.mockImplementation(async (id, oldTotal, newTotal) => {
    if (listings[id].stock !== oldTotal) {
      throw { status: 409 };
    }
    listings[id].stock = newTotal;
  });
  sharetribe.queryTransactions.mockResolvedValue({ data: [], meta: { totalPages: 1 } });
  sharetribe.transitionTransaction.mockResolvedValue({});
  sharetribe.updateTransactionMetadata.mockResolvedValue({});
  sharetribe.showTransaction.mockImplementation(async () => ({ data: memberTx }));
  sdk = {
    transactions: { show: jest.fn(async () => ({ data: { data: memberTx } })) },
    messages: { send: jest.fn().mockResolvedValue({}) },
  };
  trustedSdk = {
    transactions: {
      initiate: jest.fn().mockResolvedValue({ data: { data: { id: new UUID(DEAL) } } }),
      transition: jest.fn().mockResolvedValue({}),
    },
  };
});

const codeOf = async promise => {
  try {
    await promise;
  } catch (e) {
    return e.code;
  }
  return null;
};

const buyTerms = {
  providerItems: [{ listingId: CARD, quantity: 1 }],
  cash: { amount: 8000, from: 'customer' },
};
const swapTerms = {
  providerItems: [{ listingId: CARD, quantity: 1 }],
  customerItems: [{ listingId: BUYER_CARD, quantity: 1 }],
};

// ---------------- Terms ----------------

describe('deal terms', () => {
  const check = (raw, cards) =>
    checkTerms({
      terms: parseTerms(raw, 'AUD'),
      listingId: CARD,
      customerId: BUYER,
      providerId: SELLER,
      cardsById: new Map(
        cards.map(([id, card]) => [
          id,
          {
            id,
            authorId: SELLER,
            listingType: 'sale',
            mode: 'both',
            isPublished: true,
            availableStock: 1,
            price: { currency: 'AUD' },
            ...card,
          },
        ])
      ),
    });

  it('reads purchases, cash offers, swaps and swaps with cash', () => {
    expect(parseTerms(buyTerms, 'AUD')).toEqual({
      providerItems: [{ listingId: CARD, quantity: 1 }],
      customerItems: [],
      cash: { amount: 8000, currency: 'AUD', from: 'customer' },
    });
    expect(
      parseTerms({ ...swapTerms, cash: { amount: 500, from: 'provider' } }, 'AUD').cash
    ).toEqual({ amount: 500, currency: 'AUD', from: 'provider' });
  });

  it('refuses unreadable terms', () => {
    const bad = [
      null,
      { providerItems: [{ listingId: 'nope' }] },
      { providerItems: [{ listingId: CARD, quantity: 0 }] },
      { providerItems: [{ listingId: CARD }, { listingId: CARD }] },
      { providerItems: [{ listingId: CARD }], customerItems: [{ listingId: CARD }] },
      { providerItems: [{ listingId: CARD }], cash: { amount: 10.5, from: 'customer' } },
      { providerItems: [{ listingId: CARD }], cash: { amount: 100, from: 'someone' } },
    ];
    bad.forEach(raw => expect(() => parseTerms(raw, 'AUD')).toThrow('deal-invalid-terms'));
  });

  it('needs the card the deal is on, and something from the customer', () => {
    expect(() =>
      check({ providerItems: [{ listingId: CARD_2 }], cash: { amount: 1, from: 'customer' } }, [
        [CARD_2, {}],
      ])
    ).toThrow('deal-invalid-terms');
    expect(() => check({ providerItems: [{ listingId: CARD }] }, [[CARD, {}]])).toThrow(
      'deal-invalid-terms'
    );
    expect(() =>
      check({ providerItems: [{ listingId: CARD }], cash: { amount: 1, from: 'provider' } }, [
        [CARD, {}],
      ])
    ).toThrow('deal-invalid-terms');
  });

  it('sells only cards for sale, and swaps only cards for trade', () => {
    expect(() => check(buyTerms, [[CARD, { mode: 'trade' }]])).toThrow('deal-card-unavailable');
    expect(check(buyTerms, [[CARD, { mode: 'sale' }]])).toBeTruthy();
    expect(() =>
      check(swapTerms, [[CARD, { mode: 'sale' }], [BUYER_CARD, { authorId: BUYER }]])
    ).toThrow('deal-card-unavailable');
    expect(() =>
      check(swapTerms, [[CARD, {}], [BUYER_CARD, { authorId: BUYER, mode: 'sale' }]])
    ).toThrow('deal-card-unavailable');
    expect(
      check(swapTerms, [
        [CARD, { mode: 'trade' }],
        [BUYER_CARD, { authorId: BUYER, mode: 'trade' }],
      ])
    ).toBeTruthy();
  });

  it("refuses cards that are gone, closed, someone else's or short of copies", () => {
    expect(() => check(buyTerms, [])).toThrow('deal-card-unavailable');
    expect(() => check(buyTerms, [[CARD, { isPublished: false }]])).toThrow(
      'deal-card-unavailable'
    );
    expect(() => check(buyTerms, [[CARD, { authorId: BUYER }]])).toThrow('deal-card-unavailable');
    expect(() =>
      check({ ...buyTerms, providerItems: [{ listingId: CARD, quantity: 2 }] }, [[CARD, {}]])
    ).toThrow('deal-card-unavailable');
  });
});

// ---------------- Holds ----------------

describe('holding cards', () => {
  it('takes the copies out of stock', async () => {
    listing(CARD, { stock: 3 });
    await holdCards([{ listingId: CARD, quantity: 2 }, { listingId: CARD_2, quantity: 1 }]);
    expect(listings[CARD].stock).toBe(1);
    expect(listings[CARD_2].stock).toBe(0);
  });

  it('holds nothing when one card is short, releasing the ones already held', async () => {
    listing(CARD_2, { stock: 0 });
    await expect(
      holdCards([{ listingId: CARD, quantity: 1 }, { listingId: CARD_2, quantity: 1 }])
    ).rejects.toMatchObject({ code: 'deal-card-unavailable', details: { listingId: CARD_2 } });
    expect(listings[CARD].stock).toBe(1);
  });

  it('tries again when another change got there first', async () => {
    listing(CARD, { stock: 2 });
    let raced = false;
    sharetribe.compareAndSetStock.mockImplementation(async (id, oldTotal, newTotal) => {
      if (!raced) {
        raced = true;
        listings[id].stock -= 1;
        throw { status: 409 };
      }
      if (listings[id].stock !== oldTotal) {
        throw { status: 409 };
      }
      listings[id].stock = newTotal;
    });
    await holdCards([{ listingId: CARD, quantity: 1 }]);
    expect(listings[CARD].stock).toBe(0);
  });
});

// ---------------- Offers ----------------

describe('making an offer', () => {
  const offer = (terms, extra = {}) =>
    propose({
      sdk,
      trustedSdk,
      currentUser: user(BUYER),
      listingId: CARD,
      terms,
      message: ' Hi ',
      ...extra,
    });

  it('starts a deal with the terms and the message', async () => {
    const result = await offer(buyTerms);
    expect(result).toEqual({ transactionId: DEAL });
    const params = trustedSdk.transactions.initiate.mock.calls[0][0];
    expect(params).toMatchObject({
      processAlias: 'cardvibe-deal/release-1',
      transition: 'transition/propose',
    });
    expect(params.params.metadata.terms).toMatchObject({
      providerItems: [{ listingId: CARD, quantity: 1 }],
      cash: { amount: 8000, currency: 'AUD', from: 'customer' },
      by: 'customer',
    });
    expect(sdk.messages.send).toHaveBeenCalledWith({
      transactionId: expect.anything(),
      content: 'Hi',
    });
  });

  it('turns the conversation about the card into the offer', async () => {
    memberTx = dealTx({ lastTransition: 'transition/inquire' });
    await offer(buyTerms, { transactionId: DEAL });
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
    expect(trustedSdk.transactions.transition.mock.calls[0][0].transition).toBe(
      'transition/propose-after-inquiry'
    );
  });

  it('refuses offers on own cards, unavailable cards and a second open offer', async () => {
    expect(
      await codeOf(
        propose({ sdk, trustedSdk, currentUser: user(SELLER), listingId: CARD, terms: buyTerms })
      )
    ).toBe('deal-own-listing');
    listing(CARD, { state: 'closed' });
    expect(await codeOf(offer(buyTerms))).toBe('deal-card-unavailable');
    listing(CARD);
    sharetribe.queryTransactions.mockResolvedValue({ data: [{ id: new UUID(DEAL) }] });
    expect(await codeOf(offer(buyTerms))).toBe('deal-already-open');
    expect(trustedSdk.transactions.initiate).not.toHaveBeenCalled();
  });

  it('tells members without the right to transact', async () => {
    trustedSdk.transactions.initiate.mockRejectedValue({ status: 403 });
    expect(await codeOf(offer(buyTerms))).toBe('deal-no-permission');
  });
});

describe('replying and accepting', () => {
  it('lets only the member whose turn it is reply with new terms', async () => {
    memberTx = dealTx({ metadata: { terms: parseTerms(buyTerms, 'AUD') } });
    const reply = currentUser =>
      counter({
        sdk,
        trustedSdk,
        currentUser,
        transactionId: DEAL,
        terms: { ...buyTerms, cash: { amount: 9000, from: 'customer' } },
      });
    expect(await codeOf(reply(user(BUYER)))).toBe('deal-not-allowed');
    await reply(user(SELLER));
    const call = trustedSdk.transactions.transition.mock.calls[0][0];
    expect(call.transition).toBe('transition/counter-by-provider');
    expect(call.params.metadata.terms).toMatchObject({ cash: { amount: 9000 }, by: 'provider' });
  });

  it('holds every card on acceptance and ends deals that can no longer be met', async () => {
    const terms = parseTerms(swapTerms, 'AUD');
    memberTx = dealTx({ metadata: { terms } });
    const rival = dealTx({
      customer: '00000000-0000-4000-8000-00000000000c',
      metadata: { terms: parseTerms(buyTerms, 'AUD') },
    });
    rival.id = new UUID('00000000-0000-4000-8000-0000000000d2');
    sharetribe.queryTransactions.mockResolvedValue({ data: [rival] });

    await accept({ sdk, trustedSdk, currentUser: user(SELLER), transactionId: DEAL });

    expect(listings[CARD].stock).toBe(0);
    expect(listings[BUYER_CARD].stock).toBe(0);
    const call = trustedSdk.transactions.transition.mock.calls[0][0];
    expect(call.transition).toBe('transition/accept');
    expect(call.params.metadata.heldItems).toEqual([
      { listingId: CARD, quantity: 1 },
      { listingId: BUYER_CARD, quantity: 1 },
    ]);
    expect(sharetribe.transitionTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionId: rival.id.uuid,
        transition: 'transition/operator-decline',
      })
    );
  });

  it('accepts the latest terms as the customer after a reply', async () => {
    memberTx = dealTx({
      lastTransition: 'transition/counter-by-provider',
      metadata: { terms: parseTerms(buyTerms, 'AUD') },
    });
    expect(
      await codeOf(accept({ sdk, trustedSdk, currentUser: user(SELLER), transactionId: DEAL }))
    ).toBe('deal-not-allowed');
    await accept({ sdk, trustedSdk, currentUser: user(BUYER), transactionId: DEAL });
    expect(trustedSdk.transactions.transition.mock.calls[0][0].transition).toBe(
      'transition/accept-counter'
    );
  });

  it('ends the deal instead when a card is gone', async () => {
    memberTx = dealTx({ metadata: { terms: parseTerms(buyTerms, 'AUD') } });
    listing(CARD, { stock: 0 });
    expect(
      await codeOf(accept({ sdk, trustedSdk, currentUser: user(SELLER), transactionId: DEAL }))
    ).toBe('deal-card-unavailable');
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
    expect(sharetribe.transitionTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ transactionId: DEAL, transition: 'transition/operator-decline' })
    );
  });

  it('releases the cards when the deal moved on meanwhile', async () => {
    memberTx = dealTx({ metadata: { terms: parseTerms(buyTerms, 'AUD') } });
    trustedSdk.transactions.transition.mockRejectedValue({ status: 409 });
    expect(
      await codeOf(accept({ sdk, trustedSdk, currentUser: user(SELLER), transactionId: DEAL }))
    ).toBe('deal-wrong-state');
    expect(listings[CARD].stock).toBe(1);
  });

  it('keeps members out of deals that are not theirs', async () => {
    memberTx = dealTx();
    const stranger = user('00000000-0000-4000-8000-00000000000e');
    expect(
      await codeOf(accept({ sdk, trustedSdk, currentUser: stranger, transactionId: DEAL }))
    ).toBe('deal-not-found');
  });
});

// ---------------- After acceptance ----------------

describe('after a deal is agreed', () => {
  const accepted = (metadata = {}) =>
    dealTx({
      lastTransition: 'transition/accept',
      metadata: { heldItems: [{ listingId: CARD, quantity: 1 }], ...metadata },
    });

  it('marks a side sent, with a tracking number', async () => {
    memberTx = accepted();
    await markSent({ sdk, currentUser: user(SELLER), transactionId: DEAL, tracking: ' AB123 ' });
    expect(sharetribe.updateTransactionMetadata).toHaveBeenCalledWith(DEAL, {
      sentByProvider: { at: expect.any(String), tracking: 'AB123' },
    });
  });

  it('puts the deal on hold when a member reports a problem, from any step before completion', async () => {
    memberTx = dealTx({ lastTransition: 'transition/confirm-by-customer' });
    await reportProblem({
      sdk,
      currentUser: user(BUYER),
      transactionId: DEAL,
      reason: 'Wrong card',
    });
    expect(sharetribe.transitionTransaction).toHaveBeenCalledWith({
      transactionId: DEAL,
      transition: 'transition/operator-dispute-after-customer-confirmed',
      params: {
        metadata: { problem: { by: 'customer', reason: 'Wrong card', at: expect.any(String) } },
      },
    });
    expect(
      await codeOf(
        reportProblem({ sdk, currentUser: user(BUYER), transactionId: DEAL, reason: ' ' })
      )
    ).toBe('deal-bad-request');
    memberTx = dealTx({ lastTransition: 'transition/complete' });
    expect(
      await codeOf(
        reportProblem({ sdk, currentUser: user(BUYER), transactionId: DEAL, reason: 'x' })
      )
    ).toBe('deal-wrong-state');
  });

  it('cancels only when both members agree, and releases the cards', async () => {
    listing(CARD, { stock: 0 });
    memberTx = accepted();
    const first = await cancelDeal({ sdk, currentUser: user(BUYER), transactionId: DEAL });
    expect(first.cancelled).toBe(false);
    expect(sharetribe.updateTransactionMetadata).toHaveBeenCalledWith(DEAL, {
      cancelRequestedBy: 'customer',
    });
    expect(sharetribe.transitionTransaction).not.toHaveBeenCalled();

    memberTx = accepted({ cancelRequestedBy: 'customer' });
    const second = await cancelDeal({ sdk, currentUser: user(SELLER), transactionId: DEAL });
    expect(second.cancelled).toBe(true);
    expect(sharetribe.transitionTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ transition: 'transition/operator-cancel' })
    );
    expect(listings[CARD].stock).toBe(1);
    expect(sharetribe.updateTransactionMetadata).toHaveBeenCalledWith(DEAL, {
      holdsReleased: true,
    });
  });

  it("can't be cancelled once a side was sent", async () => {
    memberTx = accepted({ sentByProvider: { at: 'x' }, cancelRequestedBy: 'provider' });
    expect(await codeOf(cancelDeal({ sdk, currentUser: user(BUYER), transactionId: DEAL }))).toBe(
      'deal-already-sent'
    );
  });

  it('releases the cards of deals the team cancelled in Console, once', async () => {
    listing(CARD, { stock: 0 });
    const cancelled = dealTx({
      lastTransition: 'transition/operator-cancel-from-disputed',
      metadata: { heldItems: [{ listingId: CARD, quantity: 1 }] },
    });
    const done = dealTx({
      lastTransition: 'transition/operator-cancel',
      metadata: { heldItems: [{ listingId: CARD, quantity: 1 }], holdsReleased: true },
    });
    sharetribe.queryTransactions.mockResolvedValue({
      data: [cancelled, done],
      meta: { totalPages: 1 },
    });
    expect(await releaseCancelledDeals()).toBe(1);
    expect(listings[CARD].stock).toBe(1);
  });
});
