const Stripe = require('stripe');

/**
 * Stripe for CARDVIBE: Stripe Billing for memberships. Card sales and trades are arranged between
 * members, so no other payments go through Stripe. Domain services call these functions instead of
 * the Stripe SDK. The secret key (STRIPE_SECRET_KEY) must belong to the Stripe account that has the
 * membership products and prices, and the publishable key (REACT_APP_STRIPE_PUBLISHABLE_KEY) to
 * the same account.
 *
 * Never send Stripe API errors to the browser.
 */

let stripeClient = null;

const isStripeConfigured = () => !!process.env.STRIPE_SECRET_KEY;

const getStripe = () => {
  const { STRIPE_SECRET_KEY } = process.env;
  if (!STRIPE_SECRET_KEY) {
    throw new Error('STRIPE_SECRET_KEY is not set.');
  }
  if (!stripeClient) {
    stripeClient = new Stripe(STRIPE_SECRET_KEY);
  }
  return stripeClient;
};

// Stripe returns an id string, or the object when the field was expanded.
const toId = value => (value && typeof value === 'object' ? value.id : value) || null;

const isMissingResource = e => e?.code === 'resource_missing';

// Resolves to null instead of throwing when the object doesn't exist.
const nullWhenMissing = promise =>
  promise.catch(e => {
    if (isMissingResource(e)) {
      return null;
    }
    throw e;
  });

/**
 * Active prices with the given lookup keys, each with its product expanded.
 *
 * @param {Array<string>} lookupKeys
 * @returns {Promise<Array<Object>>}
 */
const listPricesByLookupKeys = async lookupKeys => {
  const result = await getStripe().prices.list({
    lookup_keys: lookupKeys,
    active: true,
    expand: ['data.product'],
    limit: Math.min(lookupKeys.length, 100),
  });
  return result.data;
};

/**
 * @param {Object} params
 * @param {string} [params.email]
 * @param {string} [params.name]
 * @param {Object} params.metadata
 * @param {string} params.idempotencyKey
 * @returns {Promise<Object>} The customer
 */
const createCustomer = ({ email, name, metadata, idempotencyKey }) =>
  getStripe().customers.create({ email, name, metadata }, { idempotencyKey });

/**
 * @param {string} customerId
 * @returns {Promise<Object|null>} The customer, null when it doesn't exist. A deleted customer has
 *   `deleted: true`.
 */
const retrieveCustomer = customerId => nullWhenMissing(getStripe().customers.retrieve(customerId));

/**
 * All the customer's subscriptions, newest first, whatever their status.
 *
 * @param {string} customerId
 * @returns {Promise<Array<Object>>}
 */
const listCustomerSubscriptions = async customerId => {
  const result = await getStripe().subscriptions.list({
    customer: customerId,
    status: 'all',
    limit: 100,
  });
  return result.data;
};

/**
 * Cancels a subscription right away, without crediting the unused time.
 *
 * @param {string} subscriptionId
 * @returns {Promise<Object>} The cancelled subscription
 */
const cancelSubscription = subscriptionId => getStripe().subscriptions.cancel(subscriptionId);

/**
 * Cancels a subscription right away and credits the unused time to the customer's balance, so it
 * pays towards their next invoice.
 *
 * @param {string} subscriptionId
 * @returns {Promise<Object>} The cancelled subscription
 */
const cancelSubscriptionWithCredit = subscriptionId =>
  getStripe().subscriptions.cancel(subscriptionId, { prorate: true, invoice_now: true });

/**
 * The subscription schedule with the prices of its phases expanded. The customer portal uses a
 * schedule for plan changes that wait until the end of the billing period.
 *
 * @param {string} scheduleId
 * @returns {Promise<Object|null>} The schedule, null when it doesn't exist
 */
const retrieveSubscriptionSchedule = scheduleId =>
  nullWhenMissing(
    getStripe().subscriptionSchedules.retrieve(scheduleId, { expand: ['phases.items.price'] })
  );

/**
 * @param {Object} params Stripe Checkout Session params
 * @returns {Promise<Object>} The session
 */
const createCheckoutSession = params => getStripe().checkout.sessions.create(params);

/**
 * @param {string} sessionId
 * @returns {Promise<Object|null>} The session, null when it doesn't exist
 */
const retrieveCheckoutSession = sessionId =>
  nullWhenMissing(getStripe().checkout.sessions.retrieve(sessionId));

/**
 * The customer's Checkout Sessions that can still be paid.
 *
 * @param {string} customerId
 * @returns {Promise<Array<Object>>}
 */
const listOpenCheckoutSessions = async customerId => {
  const result = await getStripe().checkout.sessions.list({
    customer: customerId,
    status: 'open',
    limit: 100,
  });
  return result.data;
};

/**
 * @param {string} sessionId
 * @returns {Promise<Object>} The expired session
 */
const expireCheckoutSession = sessionId => getStripe().checkout.sessions.expire(sessionId);

/**
 * A customer portal session. What the portal allows (plans to switch between, when downgrades and
 * cancellations take effect) comes from the account's default portal configuration (Stripe
 * Dashboard: Settings > Billing > Customer portal), which scripts/stripe-memberships.js sets up.
 *
 * @param {Object} params Stripe billing portal session params
 * @returns {Promise<Object>} The session, with the `url` to send the customer to
 */
const createBillingPortalSession = params => getStripe().billingPortal.sessions.create(params);

/**
 * Verifies the signature of a webhook request and parses the event.
 * Throws when the signature or the payload is invalid, or STRIPE_WEBHOOK_SECRET is not set.
 *
 * @param {Buffer|string} rawBody The request body exactly as Stripe sent it
 * @param {string} signature The Stripe-Signature header
 * @returns {Object} The event
 */
const constructWebhookEvent = (rawBody, signature) => {
  const { STRIPE_WEBHOOK_SECRET } = process.env;
  if (!STRIPE_WEBHOOK_SECRET) {
    throw new Error('STRIPE_WEBHOOK_SECRET is not set.');
  }
  return getStripe().webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET);
};

module.exports = {
  isStripeConfigured,
  toId,
  listPricesByLookupKeys,
  createCustomer,
  retrieveCustomer,
  listCustomerSubscriptions,
  cancelSubscription,
  cancelSubscriptionWithCredit,
  retrieveSubscriptionSchedule,
  createCheckoutSession,
  retrieveCheckoutSession,
  listOpenCheckoutSessions,
  expireCheckoutSession,
  createBillingPortalSession,
  constructWebhookEvent,
};
