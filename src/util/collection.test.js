import { createOwnListing } from './testData';
import {
  dealModeOf,
  isForSale,
  isForTrade,
  isKeepCard,
  isSharedKeepCard,
  shouldBePublished,
  MARKET_DEAL_MODES_FILTER,
} from './deals';
import { syncCollectionVisibility } from './collection';

const card = (publicData, state = 'published') =>
  createOwnListing('card-1', { state, publicData: { listingType: 'sale', ...publicData } });

describe('Keep cards', () => {
  it('reads keep as a deal mode that is neither for sale nor for trade', () => {
    const keep = card({ deal_mode: 'keep' });
    expect(dealModeOf(keep)).toEqual('keep');
    expect(isKeepCard(keep)).toBe(true);
    expect(isForSale(keep)).toBe(false);
    expect(isForTrade(keep)).toBe(false);
  });

  it('is shared only when its owner said so', () => {
    expect(isSharedKeepCard(card({ deal_mode: 'keep' }))).toBe(false);
    expect(isSharedKeepCard(card({ deal_mode: 'keep', collection_shared: true }))).toBe(true);
    expect(isSharedKeepCard(card({ deal_mode: 'sale', collection_shared: true }))).toBe(false);
  });

  it('leaves keep out of the marketplace filter', () => {
    expect(MARKET_DEAL_MODES_FILTER.split(',')).toEqual(['sale', 'trade', 'both', 'auction']);
  });
});

describe('shouldBePublished', () => {
  it('publishes cards on the market and shared Keep cards', () => {
    expect(shouldBePublished(card({ deal_mode: 'sale' }))).toBe(true);
    expect(shouldBePublished(card({ deal_mode: 'both' }))).toBe(true);
    expect(shouldBePublished(card({ deal_mode: 'keep', collection_shared: true }))).toBe(true);
  });

  it('closes private Keep cards and removed cards', () => {
    expect(shouldBePublished(card({ deal_mode: 'keep' }))).toBe(false);
    expect(shouldBePublished(card({ deal_mode: 'sale', collection_removed: true }))).toBe(false);
  });
});

describe('syncCollectionVisibility', () => {
  const sdkMock = () => ({
    ownListings: {
      open: jest.fn(() => Promise.resolve('opened')),
      close: jest.fn(() => Promise.resolve('closed')),
    },
  });
  const response = listing => ({ data: { data: listing } });

  it('closes a published private Keep card', async () => {
    const sdk = sdkMock();
    await expect(
      syncCollectionVisibility(sdk, response(card({ deal_mode: 'keep' })))
    ).resolves.toEqual('closed');
    expect(sdk.ownListings.close).toHaveBeenCalledTimes(1);
  });

  it('opens a closed card put back on the market', async () => {
    const sdk = sdkMock();
    await expect(
      syncCollectionVisibility(sdk, response(card({ deal_mode: 'trade' }, 'closed')))
    ).resolves.toEqual('opened');
  });

  it('leaves drafts and cards already right alone', async () => {
    const sdk = sdkMock();
    const draft = response(card({ deal_mode: 'keep' }, 'draft'));
    await expect(syncCollectionVisibility(sdk, draft)).resolves.toBe(draft);
    const listed = response(card({ deal_mode: 'sale' }));
    await expect(syncCollectionVisibility(sdk, listed)).resolves.toBe(listed);
    expect(sdk.ownListings.open).not.toHaveBeenCalled();
    expect(sdk.ownListings.close).not.toHaveBeenCalled();
  });
});
