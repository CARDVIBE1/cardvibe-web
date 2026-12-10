/**
 * Stripe objects for the membership tests, in the shape the Stripe API returns them.
 * Not a test file: jest only runs *.test.js.
 */
const product = (id, name) => ({
  id,
  object: 'product',
  name,
  metadata: {},
});

const price = (id, lookupKey, amount, prod) => ({
  id,
  object: 'price',
  lookup_key: lookupKey,
  unit_amount: amount,
  currency: 'aud',
  recurring: { interval: 'month', interval_count: 1 },
  product: prod,
});

const PRICES = {
  casual: price('price_casual', 'casual_monthly', 500, product('prod_casual', 'Casual')),
  hobbyist: price('price_hobbyist', 'hobbyist_monthly', 1000, product('prod_hobbyist', 'Hobbyist')),
  proDealer: price(
    'price_pro_dealer',
    'pro_dealer_monthly',
    2000,
    product('prod_pro_dealer', 'Pro Dealer')
  ),
};

const ALL_PRICES = [PRICES.casual, PRICES.hobbyist, PRICES.proDealer];

const PERIOD_END = 1767225600; // 2026-01-01T00:00:00Z

const subscription = ({
  id = 'sub_1',
  status = 'active',
  priceObj = PRICES.hobbyist,
  created = 1764547200,
  customer = 'cus_1',
  cancelAt = null,
  cancelAtPeriodEnd = false,
  schedule = null,
  metadata = {},
} = {}) => ({
  id,
  object: 'subscription',
  status,
  created,
  customer,
  cancel_at: cancelAt,
  cancel_at_period_end: cancelAtPeriodEnd,
  schedule,
  metadata,
  items: {
    data: [{ id: `si_${id}`, price: priceObj, current_period_end: PERIOD_END }],
  },
});

const customer = ({ id = 'cus_1', userId = 'user-1', deleted = false } = {}) =>
  deleted
    ? { id, object: 'customer', deleted: true }
    : { id, object: 'customer', metadata: { sharetribeUserId: userId } };

const currentUser = ({ id = 'user-1', stripeCustomerId } = {}) => ({
  id: { uuid: id },
  type: 'currentUser',
  attributes: {
    email: 'member@example.com',
    profile: {
      firstName: 'Ada',
      lastName: 'Card',
      metadata: stripeCustomerId ? { stripeCustomerId } : {},
    },
  },
});

const integrationUser = ({ id = 'user-1', stripeCustomerId, deleted = false } = {}) => ({
  id: { uuid: id },
  type: 'user',
  attributes: {
    deleted,
    profile: { metadata: stripeCustomerId ? { stripeCustomerId } : {} },
  },
});

module.exports = {
  PRICES,
  ALL_PRICES,
  PERIOD_END,
  subscription,
  customer,
  currentUser,
  integrationUser,
};
