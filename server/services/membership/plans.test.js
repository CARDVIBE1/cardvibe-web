jest.mock('../stripe');

const stripe = require('../stripe');
const {
  getPlans,
  clearPlanCache,
  findPlanById,
  findPlanForPrice,
  toPublicPlan,
} = require('./plans');
const { ALL_PRICES, PRICES } = require('./testFixtures');

describe('membership plans', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    clearPlanCache();
  });

  it('reads the plans from Stripe by lookup key, cheapest first', async () => {
    stripe.listPricesByLookupKeys.mockResolvedValue([...ALL_PRICES].reverse());

    const plans = await getPlans();

    expect(stripe.listPricesByLookupKeys).toHaveBeenCalledWith([
      'casual_monthly',
      'hobbyist_monthly',
      'pro_dealer_monthly',
    ]);
    expect(plans.map(p => [p.id, p.priceId, p.unitAmount])).toEqual([
      ['casual', 'price_casual', 500],
      ['hobbyist', 'price_hobbyist', 1000],
      ['pro_dealer', 'price_pro_dealer', 2000],
    ]);
  });

  it('caches the plans for five minutes', async () => {
    stripe.listPricesByLookupKeys.mockResolvedValue(ALL_PRICES);

    await getPlans({ now: 0 });
    await getPlans({ now: 4 * 60 * 1000 });
    expect(stripe.listPricesByLookupKeys).toHaveBeenCalledTimes(1);

    await getPlans({ now: 6 * 60 * 1000 });
    expect(stripe.listPricesByLookupKeys).toHaveBeenCalledTimes(2);
  });

  it('fails when a plan has no active price', async () => {
    stripe.listPricesByLookupKeys.mockResolvedValue([PRICES.casual, PRICES.hobbyist]);

    await expect(getPlans()).rejects.toThrow('pro_dealer_monthly');
  });

  it('finds the plan of a price by id, lookup key or product', async () => {
    stripe.listPricesByLookupKeys.mockResolvedValue(ALL_PRICES);
    const plans = await getPlans();

    expect(findPlanForPrice(plans, 'price_hobbyist').id).toBe('hobbyist');
    expect(findPlanForPrice(plans, PRICES.proDealer).id).toBe('pro_dealer');
    const newPriceOfCasual = { id: 'price_new', lookup_key: null, product: 'prod_casual' };
    expect(findPlanForPrice(plans, newPriceOfCasual).id).toBe('casual');
    expect(findPlanForPrice(plans, { id: 'price_other', product: 'prod_other' })).toBeNull();
    expect(findPlanById(plans, 'nope')).toBeNull();
  });

  it('gives the browser no Stripe ids', async () => {
    stripe.listPricesByLookupKeys.mockResolvedValue(ALL_PRICES);
    const [casual] = await getPlans();

    expect(toPublicPlan(casual)).toEqual({
      id: 'casual',
      name: 'Casual',
      unitAmount: 500,
      currency: 'aud',
      interval: 'month',
      intervalCount: 1,
    });
  });
});
