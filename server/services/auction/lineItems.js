const {
  calculateShippingFee,
  getProviderCommissionMaybe,
  getCustomerCommissionMaybe,
} = require('../../api-util/lineItemHelpers');
const { apiError } = require('./errors');

const ITEM_CODE = 'line-item/item';

/**
 * The line items of a bid: the bid amount for one item. Shipping and commissions are added when
 * the winner pays.
 *
 * @param {Money} bid
 * @returns {Array<Object>}
 */
const bidLineItems = bid => [
  { code: ITEM_CODE, unitPrice: bid, quantity: 1, includeFor: ['customer', 'provider'] },
];

/**
 * @param {Object} transaction an auction transaction
 * @returns {Money|null} The bid of the transaction
 */
const bidOfTransaction = transaction =>
  (transaction?.attributes?.lineItems || []).find(item => item.code === ITEM_CODE)?.unitPrice ||
  null;

/**
 * The line items when the winner pays: the winning bid, shipping when they chose it, and the
 * marketplace commissions. The bid comes from the transaction, never from the browser.
 *
 * @param {Object} params
 * @param {Object} params.transaction the winning bid's transaction
 * @param {Object} params.listing
 * @param {Object} params.orderData { deliveryMethod: 'shipping' | 'pickup' }
 * @param {Object} params.providerCommission
 * @param {Object} params.customerCommission
 * @returns {Array<Object>}
 */
const auctionPaymentLineItems = ({
  transaction,
  listing,
  orderData,
  providerCommission,
  customerCommission,
}) => {
  const bid = bidOfTransaction(transaction);
  if (!bid) {
    throw apiError(400, 'The transaction has no bid.');
  }

  const publicData = listing?.attributes?.publicData || {};
  const { deliveryMethod } = orderData || {};
  const isShipping = deliveryMethod === 'shipping' && !!publicData.shippingEnabled;
  const isPickup = deliveryMethod === 'pickup' && !!publicData.pickupEnabled;
  if (!isShipping && !isPickup) {
    throw apiError(400, 'Choose a delivery method the seller offers.');
  }

  const currency = bid.currency;
  const shippingFee = isShipping
    ? calculateShippingFee(
        publicData.shippingPriceInSubunitsOneItem,
        publicData.shippingPriceInSubunitsAdditionalItems,
        currency,
        1
      )
    : null;

  const order = {
    code: ITEM_CODE,
    unitPrice: bid,
    quantity: 1,
    includeFor: ['customer', 'provider'],
  };
  const shippingLineItems = shippingFee
    ? [
        {
          code: 'line-item/shipping-fee',
          unitPrice: shippingFee,
          quantity: 1,
          includeFor: ['customer', 'provider'],
        },
      ]
    : [];

  return [
    order,
    ...shippingLineItems,
    ...getProviderCommissionMaybe(providerCommission, order, currency),
    ...getCustomerCommissionMaybe(customerCommission, order, currency),
  ];
};

module.exports = { bidLineItems, bidOfTransaction, auctionPaymentLineItems };
