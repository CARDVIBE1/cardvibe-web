import { createListing } from './testData';
import { types as sdkTypes } from './sdkLoader';
import {
  dealModeOf,
  isForSale,
  isForTrade,
  getDealState,
  termsOf,
  listingIdsOf,
  dealKindOf,
  dealErrorCode,
} from './deals';

const { Money } = sdkTypes;

const card = publicData => createListing('card-1', { publicData });

const tx = (processName, lastTransition, extra = {}) => ({
  id: { uuid: 'tx-1' },
  type: 'transaction',
  attributes: { processName, lastTransition, metadata: {}, ...extra },
  listing: { id: { uuid: 'card-1' } },
});

describe('deal util', () => {
  it('reads how a sale card can be exchanged, sale by default', () => {
    expect(dealModeOf(card({ listingType: 'sale' }))).toBe('sale');
    expect(dealModeOf(card({ listingType: 'sale', deal_mode: 'both' }))).toBe('both');
    expect(dealModeOf(card({ listingType: 'sale', deal_mode: 'nonsense' }))).toBe('sale');
    expect(dealModeOf(card({ listingType: 'auction', deal_mode: 'trade' }))).toBeNull();

    const both = card({ listingType: 'sale', deal_mode: 'both' });
    expect([isForSale(both), isForTrade(both)]).toEqual([true, true]);
    const tradeOnly = card({ listingType: 'sale', deal_mode: 'trade' });
    expect([isForSale(tradeOnly), isForTrade(tradeOnly)]).toEqual([false, true]);
  });

  it('finds the state of deals and auction wins from the last transition', () => {
    expect(getDealState(tx('cardvibe-deal', 'transition/propose'))).toBe('proposed');
    expect(getDealState(tx('cardvibe-deal', 'transition/counter-by-provider'))).toBe('countered');
    expect(getDealState(tx('cardvibe-deal', 'transition/accept-counter'))).toBe('accepted');
    expect(getDealState(tx('cardvibe-deal', 'transition/confirm-2-by-customer'))).toBe('confirmed');
    expect(getDealState(tx('cardvibe-auction', 'transition/accept-bid'))).toBe('bid-accepted');
    expect(getDealState(tx('cardvibe-auction', 'transition/operator-dispute'))).toBe('disputed');
    expect(getDealState(tx('cardvibe-deal', null))).toBeNull();
  });

  it('reads the terms of a deal, and of an auction win from its bid', () => {
    const terms = {
      providerItems: [{ listingId: 'card-1', quantity: 2 }],
      customerItems: [{ listingId: 'card-2', quantity: 1 }],
      cash: { amount: 500, currency: 'AUD', from: 'customer' },
    };
    const deal = tx('cardvibe-deal', 'transition/propose', { metadata: { terms } });
    expect(termsOf(deal)).toBe(terms);
    expect(listingIdsOf(terms)).toEqual(['card-1', 'card-2']);
    expect(dealKindOf(terms)).toBe('swapWithCash');
    expect(dealKindOf({ ...terms, cash: null })).toBe('swap');
    expect(dealKindOf({ ...terms, customerItems: [] })).toBe('purchase');

    const win = tx('cardvibe-auction', 'transition/accept-bid', {
      lineItems: [{ code: 'line-item/item', unitPrice: new Money(12500, 'AUD'), quantity: 1 }],
    });
    expect(termsOf(win)).toEqual({
      providerItems: [{ listingId: 'card-1', quantity: 1 }],
      customerItems: [],
      cash: { amount: 12500, currency: 'AUD', from: 'customer' },
      by: 'customer',
    });
  });

  it('keeps deal error codes and maps others to deal-failed', () => {
    expect(dealErrorCode({ code: 'deal-card-unavailable' })).toBe('deal-card-unavailable');
    expect(dealErrorCode({ code: 'auction-ended' })).toBe('deal-failed');
    expect(dealErrorCode(new Error('x'))).toBe('deal-failed');
  });
});
