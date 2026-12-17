const { types } = require('sharetribe-flex-sdk');

const { Money, UUID } = types;

const LISTING_ID = '11111111-1111-4111-8111-111111111111';
const SELLER_ID = 'seller-1';
const STARTS_AT = 1000000;
const ENDS_AT = 2000000;

/**
 * An auction listing as the Integration API returns it.
 */
const auctionListing = ({
  state = 'published',
  priceAmount = 1000,
  startsAt = STARTS_AT,
  endsAt = ENDS_AT,
  bids = [],
  bidsEndAt = endsAt,
  publicData = {},
} = {}) => ({
  id: new UUID(LISTING_ID),
  type: 'listing',
  attributes: {
    state,
    price: new Money(priceAmount, 'AUD'),
    publicData: {
      listingType: 'auction',
      transactionProcessAlias: 'cardvibe-auction/release-1',
      unitType: 'item',
      auctionStartsAt: startsAt,
      auctionEndsAt: endsAt,
      shippingEnabled: true,
      pickupEnabled: true,
      shippingPriceInSubunitsOneItem: 800,
      ...publicData,
    },
    metadata: bids.length > 0 ? { auctionBids: bids, auctionEndsAt: bidsEndAt } : {},
  },
  relationships: { author: { data: { id: new UUID(SELLER_ID), type: 'user' } } },
});

/**
 * The listing's seller as the Integration API includes it with the listing (only the fields
 * the bid check asks for).
 */
const auctionSeller = ({ stripeConnected = true } = {}) => ({
  id: new UUID(SELLER_ID),
  type: 'user',
  attributes: { stripeConnected },
});

/**
 * A bid's transaction as the Integration API returns it.
 */
const bidTransaction = (id, amount, createdAt, customerId = `member-${id}`) => ({
  id: new UUID(id),
  type: 'transaction',
  relationships: { customer: { data: { id: new UUID(customerId), type: 'user' } } },
  attributes: {
    processName: 'cardvibe-auction',
    lastTransition: 'transition/place-bid',
    createdAt: new Date(createdAt),
    lineItems: [
      {
        code: 'line-item/item',
        unitPrice: new Money(amount, 'AUD'),
        quantity: 1,
        includeFor: ['customer', 'provider'],
      },
    ],
  },
});

module.exports = {
  LISTING_ID,
  SELLER_ID,
  STARTS_AT,
  ENDS_AT,
  auctionListing,
  auctionSeller,
  bidTransaction,
};
