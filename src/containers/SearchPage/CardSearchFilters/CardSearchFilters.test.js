import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import { CardSearchBar, CardSidebarFilters, isReplacedInSidebar } from './CardSearchFilters';

const { screen, fireEvent, userEvent } = testingLibrary;

const listingCategories = [
  {
    id: 'sports-cards',
    name: 'Sports Cards',
    subcategories: [
      { id: 'nba', name: 'NBA' },
      { id: 'afl', name: 'AFL' },
      { id: 'golf', name: 'Golf' },
    ],
  },
  {
    id: 'trading-card-games',
    name: 'Trading Card Games',
    subcategories: [{ id: 'pokemon', name: 'Pokémon' }],
  },
];

const CLEAR_CATEGORY = {
  pub_categoryLevel1: null,
  pub_categoryLevel2: null,
  pub_categoryLevel3: null,
};

const renderSidebar = (urlQueryParams = {}) => {
  const onUpdateFilters = jest.fn();
  render(<CardSidebarFilters urlQueryParams={urlQueryParams} onUpdateFilters={onUpdateFilters} />);
  return onUpdateFilters;
};

const renderBar = (urlQueryParams = {}) => {
  const onUpdateFilters = jest.fn();
  const onSubmitKeywords = jest.fn();
  render(
    <CardSearchBar
      urlQueryParams={urlQueryParams}
      listingCategories={listingCategories}
      onUpdateFilters={onUpdateFilters}
      onSubmitKeywords={onSubmitKeywords}
    />
  );
  return { onUpdateFilters, onSubmitKeywords };
};

describe('CardSidebarFilters', () => {
  it('shows cards for sale, for trade or at auction', () => {
    const onUpdateFilters = renderSidebar();

    fireEvent.click(screen.getByRole('button', { name: 'CardSearchFilters.forSale' }));
    expect(onUpdateFilters).toHaveBeenLastCalledWith({
      pub_listingType: 'free-listing',
      pub_available_for: 'Sale,Both',
    });

    fireEvent.click(screen.getByRole('button', { name: 'CardSearchFilters.forTrade' }));
    expect(onUpdateFilters).toHaveBeenLastCalledWith({
      pub_listingType: 'free-listing',
      pub_available_for: 'Trade,Both',
    });

    fireEvent.click(screen.getByRole('button', { name: 'CardSearchFilters.auctions' }));
    expect(onUpdateFilters).toHaveBeenLastCalledWith({
      pub_listingType: 'auction',
      pub_available_for: null,
    });
  });

  it('marks the chosen listing type and clears it', () => {
    const onUpdateFilters = renderSidebar({
      pub_listingType: 'free-listing',
      pub_available_for: 'Trade,Both',
    });

    expect(screen.getByRole('button', { name: 'CardSearchFilters.forTrade' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'CardSearchFilters.all' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );

    fireEvent.click(screen.getByRole('button', { name: 'FilterPlain.clear' }));
    expect(onUpdateFilters).toHaveBeenCalledWith({
      pub_listingType: null,
      pub_available_for: null,
    });
  });

  it('has no Clear button when all listings are shown', () => {
    renderSidebar();
    expect(screen.getByRole('button', { name: 'CardSearchFilters.all' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByRole('button', { name: 'FilterPlain.clear' })).not.toBeInTheDocument();
  });
});

describe('when the page path fixes the listing type', () => {
  it('leaves out the listing type buttons', () => {
    render(
      <>
        <CardSidebarFilters
          urlQueryParams={{}}
          onUpdateFilters={jest.fn()}
          showListingTypes={false}
        />
        <CardSearchBar
          urlQueryParams={{}}
          listingCategories={listingCategories}
          onUpdateFilters={jest.fn()}
          onSubmitKeywords={jest.fn()}
          showListingTypes={false}
        />
      </>
    );
    expect(screen.queryByText('FilterComponent.listingTypeLabel')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'CardSearchFilters.forSale' })
    ).not.toBeInTheDocument();
    // The phone bar keeps its category buttons
    expect(screen.getByRole('button', { name: 'Pokémon' })).toBeInTheDocument();
  });
});

describe('isReplacedInSidebar', () => {
  it('replaces the listing type and "Available for" filters only', () => {
    expect(isReplacedInSidebar({ key: 'listingType', schemaType: 'listingType' })).toBe(true);
    expect(isReplacedInSidebar({ key: 'available_for', schemaType: 'enum' })).toBe(true);
    expect(isReplacedInSidebar({ key: 'categoryLevel', schemaType: 'category' })).toBe(false);
    expect(isReplacedInSidebar({ key: 'condition', schemaType: 'enum' })).toBe(false);
  });
});

describe('CardSearchBar', () => {
  it('searches for the keywords typed', async () => {
    const { onSubmitKeywords } = renderBar();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('CardSearchFilters.searchLabel'), 'charizard{Enter}');
    expect(onSubmitKeywords).toHaveBeenCalledWith('charizard');
  });

  it('shows the category buttons that exist, in the design order', () => {
    renderBar();
    const row = screen.getByRole('list', { name: 'CardSearchFilters.categoriesLabel' });
    // Golf has no button of its own: it is under More
    expect(Array.from(row.querySelectorAll('button')).map(b => b.textContent)).toEqual([
      'NBA',
      'AFL',
      'Pokémon',
      'CardSearchFilters.more',
    ]);
  });

  it('selects a category and clears it when it is selected again', () => {
    const { onUpdateFilters } = renderBar({
      pub_categoryLevel1: 'sports-cards',
      pub_categoryLevel2: 'nba',
    });
    const nba = screen.getByRole('button', { name: 'NBA' });
    expect(nba).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(nba);
    expect(onUpdateFilters).toHaveBeenLastCalledWith(CLEAR_CATEGORY);

    fireEvent.click(screen.getByRole('button', { name: 'Pokémon' }));
    expect(onUpdateFilters).toHaveBeenLastCalledWith({
      ...CLEAR_CATEGORY,
      pub_categoryLevel1: 'trading-card-games',
      pub_categoryLevel2: 'pokemon',
    });
  });

  it('lists every category under More', () => {
    const { onUpdateFilters } = renderBar();
    expect(screen.queryByRole('button', { name: 'Golf' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'CardSearchFilters.more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Golf' }));
    expect(onUpdateFilters).toHaveBeenCalledWith({
      ...CLEAR_CATEGORY,
      pub_categoryLevel1: 'sports-cards',
      pub_categoryLevel2: 'golf',
    });
  });

  it('has the listing type buttons', () => {
    const { onUpdateFilters } = renderBar();
    fireEvent.click(screen.getByRole('button', { name: 'CardSearchFilters.auctions' }));
    expect(onUpdateFilters).toHaveBeenCalledWith({
      pub_listingType: 'auction',
      pub_available_for: null,
    });
  });
});
