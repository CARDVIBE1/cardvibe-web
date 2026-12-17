import { createOwnListing, createStock } from '../../../util/testData';
import { countByTab, collectionCards, filterCards, sportsOf, tabsOf } from './collectionHelpers';

const card = (id, publicData, { state = 'published', stock = 1, title } = {}) => ({
  ...createOwnListing(id, {
    state,
    ...(title ? { title } : {}),
    publicData: { listingType: 'sale', ...publicData },
  }),
  currentStock: stock == null ? null : createStock(`${id}-stock`, { quantity: stock }),
});

const cards = [
  card('sale', { deal_mode: 'sale', categoryLevel2: 'nba', player: 'LeBron James' }),
  card('trade', { deal_mode: 'trade', categoryLevel2: 'afl' }),
  card('both', { deal_mode: 'both', categoryLevel2: 'nba' }),
  card('keep', { deal_mode: 'keep', categoryLevel2: 'nba' }, { state: 'closed', stock: 3 }),
  card('sold', { deal_mode: 'sale' }, { stock: 0 }),
  card('auction', { listingType: 'auction', deal_mode: 'auction' }),
  card('ended', { listingType: 'auction', deal_mode: 'auction' }, { state: 'closed' }),
  card('removed', { deal_mode: 'sale', collection_removed: true }, { state: 'closed' }),
];

describe('My Collection tabs', () => {
  it('puts each card in its tabs', () => {
    expect(tabsOf(cards[0])).toEqual(['sale']);
    expect(tabsOf(cards[1])).toEqual(['trade']);
    expect(tabsOf(cards[2])).toEqual(['sale', 'trade']);
    expect(tabsOf(cards[3])).toEqual(['keep']);
    expect(tabsOf(cards[4])).toEqual(['done']);
    expect(tabsOf(cards[5])).toEqual(['sale']);
    expect(tabsOf(cards[6])).toEqual(['done']);
  });

  it('leaves removed cards out and counts the rest', () => {
    const collection = collectionCards(cards);
    expect(collection.map(c => c.id.uuid)).not.toContain('removed');
    expect(countByTab(collection)).toEqual({ all: 7, sale: 3, trade: 2, keep: 1, done: 2 });
  });

  it('a Keep card with no copies left stays in Keep', () => {
    expect(tabsOf(card('k0', { deal_mode: 'keep' }, { stock: 0 }))).toEqual(['keep']);
  });
});

describe('My Collection search', () => {
  const collection = collectionCards(cards);

  it('filters by tab, sport and words in the card fields', () => {
    expect(filterCards(collection, { tab: 'trade' }).map(c => c.id.uuid)).toEqual([
      'trade',
      'both',
    ]);
    expect(filterCards(collection, { sport: 'nba' }).map(c => c.id.uuid)).toEqual([
      'sale',
      'both',
      'keep',
    ]);
    expect(filterCards(collection, { keywords: 'lebron JAMES' }).map(c => c.id.uuid)).toEqual([
      'sale',
    ]);
    expect(filterCards(collection, { tab: 'keep', keywords: 'lebron' })).toEqual([]);
  });

  it('names the sports of the cards from the category tree', () => {
    const categories = [
      {
        id: 'sport',
        name: 'Sport',
        subcategories: [{ id: 'nba', name: 'NBA' }, { id: 'afl', name: 'AFL' }],
      },
    ];
    expect(sportsOf(collection, categories)).toEqual([
      { id: 'afl', name: 'AFL' },
      { id: 'nba', name: 'NBA' },
    ]);
  });
});
