const { types } = require('sharetribe-flex-sdk');
const { auctionPaymentLineItems, bidLineItems, bidOfTransaction } = require('./lineItems');
const { auctionListing, bidTransaction } = require('./testFixtures');

const { Money } = types;

const providerCommission = { percentage: 10 };
const customerCommission = { percentage: 0 };

const pay = (deliveryMethod, listing = auctionListing()) =>
  auctionPaymentLineItems({
    transaction: bidTransaction('tx-1', 4500, 1),
    listing,
    orderData: { deliveryMethod },
    providerCommission,
    customerCommission,
  });

describe('auction line items', () => {
  it('puts the bid on one item', () => {
    expect(bidLineItems(new Money(4500, 'AUD'))).toEqual([
      {
        code: 'line-item/item',
        unitPrice: new Money(4500, 'AUD'),
        quantity: 1,
        includeFor: ['customer', 'provider'],
      },
    ]);
  });

  it('reads the bid from the transaction', () => {
    expect(bidOfTransaction(bidTransaction('tx-1', 4500, 1))).toEqual(new Money(4500, 'AUD'));
    expect(bidOfTransaction({ attributes: { lineItems: [] } })).toBeNull();
  });

  it('charges the winning bid, shipping and the commission', () => {
    const lineItems = pay('shipping');
    expect(lineItems.map(item => item.code)).toEqual([
      'line-item/item',
      'line-item/shipping-fee',
      'line-item/provider-commission',
    ]);
    expect(lineItems[0].unitPrice).toEqual(new Money(4500, 'AUD'));
    expect(lineItems[1].unitPrice).toEqual(new Money(800, 'AUD'));
    expect(lineItems[2]).toMatchObject({ percentage: -10, includeFor: ['provider'] });
  });

  it('charges no shipping for pickup', () => {
    expect(pay('pickup').map(item => item.code)).toEqual([
      'line-item/item',
      'line-item/provider-commission',
    ]);
  });

  it('refuses a delivery method the seller does not offer', () => {
    const shippingOnly = auctionListing({ publicData: { pickupEnabled: false } });
    expect(() => pay('pickup', shippingOnly)).toThrow('Choose a delivery method');
    expect(() => pay(undefined)).toThrow('Choose a delivery method');
  });

  it('refuses a transaction without a bid', () => {
    expect(() =>
      auctionPaymentLineItems({
        transaction: { attributes: { lineItems: [] } },
        listing: auctionListing(),
        orderData: { deliveryMethod: 'pickup' },
      })
    ).toThrow('The transaction has no bid.');
  });
});
