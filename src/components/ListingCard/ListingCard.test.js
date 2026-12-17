import React from 'react';
import '@testing-library/jest-dom';

import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import { createUser, createListing, fakeIntl } from '../../util/testData';
import { types as sdkTypes } from '../../util/sdkLoader';

import { ListingCard } from './ListingCard';

const { screen } = testingLibrary;
const { Money } = sdkTypes;

const getConfig = () => {
  const hostedConfig = getHostedConfiguration();
  return {
    ...hostedConfig,
    listingTypes: {
      listingTypes: [
        {
          id: 'free-inquiry',
          label: 'Free inquiry',
          transactionProcess: {
            name: 'default-inquiry',
            alias: 'default-inquiry/release-1',
          },
          unitType: 'inquiry',
          defaultListingFields: {
            price: false,
          },
        },
      ],
    },
  };
};

describe('ListingCard', () => {
  it('matches snapshot', () => {
    // This is quite small component what comes to rendered HTML
    // For now, we rely on snapshot-testing.
    const listing = createListing('listing1', {}, { author: createUser('user1') });
    const tree = render(<ListingCard listing={listing} intl={fakeIntl} />);
    expect(tree.asFragment().firstChild).toMatchSnapshot();
  });

  it('matches snapshot without price', () => {
    const config = getConfig();
    const listing = createListing(
      'listing1',
      { publicData: { listingType: 'free-inquiry' } },
      { author: createUser('user1') }
    );
    const tree = render(<ListingCard listing={listing} intl={fakeIntl} />, { config });
    expect(tree.asFragment().firstChild).toMatchSnapshot();
  });

  describe('card details', () => {
    // The hosted "State" listing field, as CardVibe sets it up in Console
    const getConfigWithStateField = () => {
      const hostedConfig = getHostedConfiguration();
      const stateField = {
        key: 'state',
        scope: 'public',
        schemaType: 'enum',
        label: 'State',
        enumOptions: [{ option: 'nsw', label: 'NSW' }],
        filterConfig: { showFilter: true, group: 'primary' },
        saveConfig: { required: true },
      };
      return {
        ...hostedConfig,
        listingFields: {
          listingFields: [...hostedConfig.listingFields.listingFields, stateField],
        },
      };
    };

    const cardListing = (listingType, dealMode) =>
      createListing(
        'listing1',
        {
          title: '2023 Panini Prizm',
          price: new Money(2500, 'USD'),
          publicData: {
            player: 'LeBron James Silver',
            listingType,
            deal_mode: dealMode,
            state: 'nsw',
          },
        },
        { author: createUser('user1') }
      );

    it('shows the player, how the card is offered and the seller state', () => {
      render(<ListingCard listing={cardListing('sale', 'sale')} showCardDetails />, {
        config: getConfigWithStateField(),
      });

      expect(screen.getByText('2023 Panini Prizm')).toBeInTheDocument();
      expect(screen.getByText('LeBron James Silver')).toBeInTheDocument();
      expect(screen.getByText('ListingCard.badgeSale')).toBeInTheDocument();
      expect(screen.getByText('NSW')).toBeInTheDocument();
      // The search card has no author line
      expect(screen.queryByText('ListingCard.author')).not.toBeInTheDocument();
    });

    it('labels sale cards by how they can be exchanged', () => {
      const { unmount } = render(
        <ListingCard listing={cardListing('sale', 'both')} showCardDetails />
      );
      expect(screen.getByText('ListingCard.badgeBoth')).toBeInTheDocument();
      expect(screen.queryByText('ListingCard.badgeSale')).not.toBeInTheDocument();
      unmount();

      render(<ListingCard listing={cardListing('sale', 'trade')} showCardDetails />);
      expect(screen.getByText('ListingCard.badgeTrade')).toBeInTheDocument();
    });

    it('leaves out the badge and state when they are unknown', () => {
      render(<ListingCard listing={cardListing(undefined)} showCardDetails />);

      expect(screen.queryByText(/ListingCard\.badge/)).not.toBeInTheDocument();
      expect(screen.queryByText('NSW')).not.toBeInTheDocument();
    });
  });
});
