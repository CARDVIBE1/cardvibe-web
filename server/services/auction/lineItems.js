const ITEM_CODE = 'line-item/item';

/**
 * The line items of a bid: the bid amount for one item. No money moves through CardVibe: the
 * winner and the seller settle the bid themselves.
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

module.exports = { bidLineItems, bidOfTransaction };
