/* eslint-disable no-console */
import React from 'react';
import ListingCard from './ListingCard';
import { createUser, createListing, fakeIntl } from '../../util/testData';
import { types as sdkTypes } from '../../util/sdkLoader';

const { Money, UUID } = sdkTypes;

const listing = createListing('listing1', {}, { author: createUser('user1') });

const ListingCardWrapper = props => (
  <div style={{ maxWidth: '400px' }}>
    <ListingCard {...props} />
  </div>
);

export const ListingCardWrapped = {
  component: ListingCardWrapper,
  props: {
    intl: fakeIntl,
    listing,
  },
};

// CardVibe search cards: a stand-in card photo, since the styleguide has no real listings
const cardArt = encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#0e7490"/><stop offset="1" stop-color="#6d28d9"/>' +
    '</linearGradient></defs><rect width="400" height="400" fill="url(#g)"/>' +
    '<text x="200" y="212" font-family="sans-serif" font-size="36" fill="#fff" ' +
    'text-anchor="middle">Card photo</text></svg>'
);
const cardImage = {
  id: new UUID('example-card-image'),
  type: 'image',
  attributes: {
    variants: {
      'listing-card': {
        name: 'listing-card',
        width: 400,
        height: 400,
        url: `data:image/svg+xml;charset=utf-8,${cardArt}`,
      },
    },
  },
};

const createCardListing = (id, { title, player, amount, availableFor, state, auction }) => {
  const auctionEndsAt = Math.floor(Date.now() / 1000) + 2 * 24 * 3600;
  const auctionData = auction
    ? {
        listingType: 'auction',
        transactionProcessAlias: 'cardvibe-auction/release-1',
        auctionStartsAt: auctionEndsAt - 7 * 24 * 3600,
        auctionEndsAt,
      }
    : { listingType: 'free-listing', available_for: availableFor };
  return createListing(
    id,
    {
      title,
      price: new Money(amount, 'AUD'),
      publicData: { player, state, ...auctionData },
      metadata: auction
        ? { auctionEndsAt, auctionHighestBid: auction.highestBid, auctionBidCount: 3 }
        : {},
    },
    { author: createUser('seller'), images: [cardImage] }
  );
};

const cardListings = [
  createCardListing('card-sale', {
    title: '2023 Panini Prizm',
    player: 'LeBron James Silver',
    amount: 2500,
    availableFor: 'Sale',
    state: 'nsw',
  }),
  createCardListing('card-trade', {
    title: '2022 Panini Prizm',
    player: 'Patrick Mahomes II',
    amount: 4000,
    availableFor: 'Trade',
    state: 'vic',
  }),
  createCardListing('card-both', {
    title: '2023 Panini Mosaic',
    player: 'Luka Doncic',
    amount: 3000,
    availableFor: 'Both',
    state: 'qld',
  }),
  createCardListing('card-auction', {
    title: '1999 Pokémon Base Set Charizard Holo',
    player: 'Charizard',
    amount: 12000,
    state: 'wa',
    auction: { highestBid: 15000 },
  }),
];

const CardVibeSearchCards = () => (
  <ul
    style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 220px))',
      gap: '20px',
      margin: 0,
      padding: 0,
      listStyle: 'none',
    }}
  >
    {cardListings.map(l => (
      <li key={l.id.uuid}>
        <ListingCard listing={l} showCardDetails lazyLoadImage={false} />
      </li>
    ))}
  </ul>
);

export const CardVibeSearchCardsExample = {
  component: CardVibeSearchCards,
  props: {},
};
