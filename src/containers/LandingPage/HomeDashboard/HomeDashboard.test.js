import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { createCurrentUser, createListing } from '../../../util/testData';
import { types as sdkTypes } from '../../../util/sdkLoader';

import HomeDashboard from './HomeDashboard';

const { screen, within } = testingLibrary;
const { Money } = sdkTypes;

const currentUser = createCurrentUser('user-1', {
  profile: { firstName: 'Alex', lastName: 'B', displayName: 'Alex B', abbreviatedName: 'AB' },
});

const tradeListing = createListing(
  'listing-trade',
  {
    title: 'Charizard holo',
    price: new Money(8000, 'USD'),
    publicData: { listingType: 'free-listing', available_for: 'Trade' },
  },
  { images: [] }
);

const auctionEndsAt = Math.floor(Date.now() / 1000) + 3600;
const auctionListing = createListing(
  'listing-auction',
  {
    title: 'Luka Doncic rookie',
    price: new Money(2000, 'USD'),
    publicData: {
      transactionProcessAlias: 'cardvibe-auction/release-1',
      auctionStartsAt: auctionEndsAt - 7200,
      auctionEndsAt,
    },
    metadata: { auctionEndsAt, auctionHighestBid: 3500, auctionBidCount: 2 },
  },
  { images: [] }
);

describe('HomeDashboard', () => {
  it('welcomes a visitor and links the four shortcuts', () => {
    render(<HomeDashboard sectionId="home" listings={[]} />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'HomeDashboard.welcome' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'HomeDashboard.startSearching' })).toHaveAttribute(
      'href',
      '/s'
    );

    const shortcuts = within(
      screen.getByRole('navigation', { name: 'HomeDashboard.shortcutsLabel' })
    );
    expect(shortcuts.getByRole('link', { name: 'HomeDashboard.buy' })).toHaveAttribute(
      'href',
      '/s'
    );
    expect(shortcuts.getByRole('link', { name: 'HomeDashboard.sell' })).toHaveAttribute(
      'href',
      '/l/new'
    );
    expect(shortcuts.getByRole('link', { name: 'HomeDashboard.trade' })).toHaveAttribute(
      'href',
      '/s?pub_listingType=free-listing&pub_available_for=Trade,Both'
    );
    expect(shortcuts.getByRole('link', { name: 'HomeDashboard.myCollection' })).toHaveAttribute(
      'href',
      '/listings'
    );
  });

  it('welcomes a member by first name', () => {
    render(<HomeDashboard sectionId="home" currentUser={currentUser} listings={[]} />, {
      messages: { 'HomeDashboard.welcomeBack': 'Welcome back, {name}' },
    });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Welcome back, Alex' })
    ).toBeInTheDocument();
  });

  it('shows the newest cards with their price and how they are offered', () => {
    render(<HomeDashboard sectionId="home" listings={[tradeListing, auctionListing]} />);

    const tradeCard = within(screen.getByRole('link', { name: /Charizard holo/ }));
    expect(tradeCard.getByText('$80.00')).toBeInTheDocument();
    expect(tradeCard.getByText('HomeDashboard.badgeTrade')).toBeInTheDocument();

    // An auction shows its highest bid, not the starting bid
    const auctionCard = within(screen.getByRole('link', { name: /Luka Doncic rookie/ }));
    expect(auctionCard.getByText('$35.00')).toBeInTheDocument();
    expect(auctionCard.getByText('HomeDashboard.badgeAuction')).toBeInTheDocument();
  });

  it('says so when no cards are listed yet', () => {
    render(<HomeDashboard sectionId="home" listings={[]} />);

    expect(screen.getByText('HomeDashboard.noListings')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'HomeDashboard.listCard' })).toHaveAttribute(
      'href',
      '/l/new'
    );
  });

  it('says so when the newest cards could not be loaded', () => {
    render(<HomeDashboard sectionId="home" listings={[]} error={{ type: 'error' }} />);

    expect(screen.getByText('HomeDashboard.loadError')).toBeInTheDocument();
  });
});
