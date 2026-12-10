/**
 * Sets up CARDVIBE memberships in Stripe: the products and monthly prices of the plans, and the
 * account's default customer portal settings, which let members switch between them. The app
 * opens the portal without naming a configuration, so Stripe uses that default. Safe to run
 * again: it finds the products and prices it made earlier by lookup key and metadata, only adds
 * what is missing or changed, and updates the default portal settings in place.
 *
 *   node scripts/stripe-memberships.js          (test mode key in STRIPE_SECRET_KEY)
 *   node scripts/stripe-memberships.js --live   (needed for a live mode key)
 *
 * Reads STRIPE_SECRET_KEY from .env. The default portal settings are the ones in the Stripe
 * Dashboard (Settings > Billing > Customer portal), so this replaces changes made there by hand.
 *
 * A price can't be changed in Stripe. To change a plan's price, edit PLANS and run this again: it
 * makes a new price, moves the lookup key to it and archives the old one. Existing members keep
 * the old price until they change plans.
 */
require('dotenv').config({ quiet: true });
const Stripe = require('stripe');

const CURRENCY = 'aud';

// The ids and lookup keys must match server/services/membership/plans.js.
// Prices are in cents. Placeholders until the plan prices are decided.
const PLANS = [
  { id: 'casual', name: 'Casual', lookupKey: 'casual_monthly', unitAmount: 500 },
  { id: 'hobbyist', name: 'Hobbyist', lookupKey: 'hobbyist_monthly', unitAmount: 1000 },
  { id: 'pro_dealer', name: 'Pro Dealer', lookupKey: 'pro_dealer_monthly', unitAmount: 2000 },
];

const PRODUCT_DESCRIPTION = 'CARDVIBE membership: list your cards and trade with other members.';
const PORTAL_CONFIGURATION_NAME = 'CARDVIBE memberships';

const fail = message => {
  console.error(message);
  process.exit(1);
};

// The plan's current price (by lookup key) with its product
const findPrice = async (stripe, plan) => {
  const { data } = await stripe.prices.list({
    lookup_keys: [plan.lookupKey],
    expand: ['data.product'],
    limit: 1,
  });
  return data[0] || null;
};

// The plan's product: the current price's, or one this script made before the price
const findProduct = async (stripe, plan, price) => {
  if (price?.product && typeof price.product === 'object' && !price.product.deleted) {
    return price.product;
  }
  for await (const product of stripe.products.list({ limit: 100 })) {
    if (product.metadata?.membership_plan === plan.id) {
      return product;
    }
  }
  return null;
};

const ensureProduct = async (stripe, plan, price) => {
  const existing = await findProduct(stripe, plan, price);
  if (!existing) {
    const created = await stripe.products.create({
      name: plan.name,
      description: PRODUCT_DESCRIPTION,
      metadata: { membership_plan: plan.id },
    });
    console.log(`Product ${plan.name}: made ${created.id}`);
    return created;
  }
  if (!existing.active || existing.name !== plan.name) {
    const updated = await stripe.products.update(existing.id, { active: true, name: plan.name });
    console.log(`Product ${plan.name}: updated ${updated.id}`);
    return updated;
  }
  console.log(`Product ${plan.name}: ${existing.id}`);
  return existing;
};

const ensurePrice = async (stripe, plan, product, existing) => {
  const existingProductId =
    existing && typeof existing.product === 'object' ? existing.product.id : existing?.product;
  const isSame =
    existing &&
    existing.active &&
    existingProductId === product.id &&
    existing.currency === CURRENCY &&
    existing.unit_amount === plan.unitAmount &&
    existing.recurring?.interval === 'month' &&
    (existing.recurring?.interval_count || 1) === 1;

  if (isSame) {
    console.log(`Price ${plan.lookupKey}: ${existing.id}`);
    return existing;
  }

  const created = await stripe.prices.create({
    product: product.id,
    currency: CURRENCY,
    unit_amount: plan.unitAmount,
    recurring: { interval: 'month' },
    lookup_key: plan.lookupKey,
    // Moves the lookup key from the old price to this one
    transfer_lookup_key: true,
    metadata: { membership_plan: plan.id },
  });
  if (existing?.active) {
    await stripe.prices.update(existing.id, { active: false });
  }
  console.log(
    `Price ${plan.lookupKey}: made ${created.id}${existing ? ` (was ${existing.id})` : ''}`
  );
  return created;
};

const portalFeatures = productsWithPrices => ({
  // Members change their email in CARDVIBE, so the portal doesn't offer it.
  customer_update: { enabled: false },
  invoice_history: { enabled: true },
  payment_method_update: { enabled: true },
  subscription_cancel: {
    enabled: true,
    // The membership lasts until the end of the period that was paid for
    mode: 'at_period_end',
    proration_behavior: 'none',
    cancellation_reason: {
      enabled: true,
      options: ['too_expensive', 'missing_features', 'unused', 'other'],
    },
  },
  subscription_update: {
    enabled: true,
    default_allowed_updates: ['price'],
    products: productsWithPrices,
    // Upgrades are charged right away for the rest of the period
    proration_behavior: 'always_invoice',
    // Downgrades start at the end of the period that was paid for
    schedule_at_period_end: {
      conditions: [{ type: 'decreasing_item_amount' }, { type: 'shortening_interval' }],
    },
  },
});

// The account's default portal configuration, the one Stripe uses for portal sessions that name
// none (as the app's don't). An account's first configuration becomes its default.
const ensurePortalConfiguration = async (stripe, productsWithPrices) => {
  // No default return URL: each portal session sets its own (server/services/membership/portal.js)
  const params = {
    business_profile: {
      headline: 'Manage your CARDVIBE membership',
    },
    features: portalFeatures(productsWithPrices),
    metadata: { name: PORTAL_CONFIGURATION_NAME },
  };

  const { data } = await stripe.billingPortal.configurations.list({ is_default: true, limit: 1 });
  const [current] = data;
  if (current) {
    const updated = await stripe.billingPortal.configurations.update(current.id, params);
    console.log(`Portal configuration: updated the default, ${updated.id}`);
    return updated;
  }
  const created = await stripe.billingPortal.configurations.create(params);
  if (!created.is_default) {
    fail(
      `Portal configuration: made ${created.id}, but Stripe didn't make it the default, so the app won't use it.`
    );
  }
  console.log(`Portal configuration: made the default, ${created.id}`);
  return created;
};

const main = async () => {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    fail('STRIPE_SECRET_KEY is not set.');
  }
  const isLive = /^(sk|rk)_live_/.test(key);
  if (isLive && !process.argv.includes('--live')) {
    fail('STRIPE_SECRET_KEY is a live mode key. Run again with --live to set up live mode.');
  }

  const stripe = new Stripe(key);
  const account = await stripe.accounts.retrieve();
  const accountName = account.settings?.dashboard?.display_name || account.business_profile?.name;
  console.log(
    `Stripe account ${account.id} (${accountName || 'no name'}), ${isLive ? 'LIVE' : 'test'} mode`
  );

  const productsWithPrices = [];
  for (const plan of PLANS) {
    const existingPrice = await findPrice(stripe, plan);
    const product = await ensureProduct(stripe, plan, existingPrice);
    const price = await ensurePrice(stripe, plan, product, existingPrice);
    productsWithPrices.push({ product: product.id, prices: [price.id] });
  }

  await ensurePortalConfiguration(stripe, productsWithPrices);
};

main().catch(e => {
  console.error(e.message);
  process.exit(1);
});
