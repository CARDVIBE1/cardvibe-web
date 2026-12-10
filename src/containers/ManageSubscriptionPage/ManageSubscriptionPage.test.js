import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { ManageSubscriptionPageComponent } from './ManageSubscriptionPage';
import { getStripeReturn } from './ManageSubscriptionPage.duck';

const { screen, within, userEvent } = testingLibrary;

const plan = (id, name, unitAmount) => ({
  id,
  name,
  unitAmount,
  currency: 'aud',
  interval: 'month',
  intervalCount: 1,
});

const plans = [
  plan('casual', 'Casual', 500),
  plan('hobbyist', 'Hobbyist', 1000),
  plan('pro_dealer', 'Pro Dealer', 2000),
];

const hobbyistMembership = {
  planId: 'hobbyist',
  status: 'active',
  currentPeriodEnd: '2027-01-09T00:00:00.000Z',
  cancelAt: null,
  scheduledPlanId: null,
  scheduledChangeAt: null,
};

// Never resolves, so the page doesn't try to leave for Stripe in the test
const pendingRedirect = () => new Promise(() => {});

const renderPage = props =>
  render(
    <ManageSubscriptionPageComponent
      currentUser={createCurrentUser('user1')}
      scrollingDisabled={false}
      plans={plans}
      membership={null}
      loadInProgress={false}
      loadError={null}
      redirectTarget={null}
      redirectError={null}
      onRedirectToStripe={jest.fn(pendingRedirect)}
      onClearRedirect={() => null}
      {...props}
    />
  );

const planCard = name => screen.getByRole('region', { name });

describe('ManageSubscriptionPageComponent', () => {
  it('lets a user without a membership subscribe to any plan', async () => {
    const user = userEvent.setup();
    const onRedirectToStripe = jest.fn(pendingRedirect);
    renderPage({ onRedirectToStripe });

    expect(
      screen.getAllByRole('button', { name: 'ManageSubscriptionPage.subscribe' })
    ).toHaveLength(3);
    expect(screen.queryByText('ManageSubscriptionPage.subscribedBadge')).not.toBeInTheDocument();

    await user.click(
      within(planCard('Hobbyist')).getByRole('button', {
        name: 'ManageSubscriptionPage.subscribe',
      })
    );
    expect(onRedirectToStripe).toHaveBeenCalledWith({ action: 'checkout', planId: 'hobbyist' });
  });

  it("marks the member's plan and opens billing or a plan change", async () => {
    const user = userEvent.setup();
    const onRedirectToStripe = jest.fn(pendingRedirect);
    renderPage({ membership: hobbyistMembership, onRedirectToStripe });

    const current = planCard('Hobbyist');
    expect(within(current).getByText('ManageSubscriptionPage.subscribedBadge')).toBeInTheDocument();
    expect(within(planCard('Casual')).getByRole('button')).toHaveTextContent(
      'ManageSubscriptionPage.switch'
    );
    expect(within(planCard('Pro Dealer')).getByRole('button')).toHaveTextContent(
      'ManageSubscriptionPage.upgrade'
    );

    await user.click(within(current).getByRole('button'));
    expect(onRedirectToStripe).toHaveBeenLastCalledWith({ action: 'portal' });

    await user.click(within(planCard('Pro Dealer')).getByRole('button'));
    expect(onRedirectToStripe).toHaveBeenLastCalledWith({
      action: 'portal',
      planId: 'pro_dealer',
    });
  });

  it('disables the other buttons while Stripe is being opened', () => {
    renderPage({
      membership: hobbyistMembership,
      redirectTarget: { action: 'portal', planId: 'pro_dealer' },
    });

    expect(within(planCard('Casual')).getByRole('button')).toBeDisabled();
    expect(within(planCard('Hobbyist')).getByRole('button')).toBeDisabled();
  });

  it('tells a member when the membership ends', () => {
    renderPage({
      membership: { ...hobbyistMembership, cancelAt: '2027-01-09T00:00:00.000Z' },
    });

    expect(screen.getByText('ManageSubscriptionPage.endsOn')).toBeInTheDocument();
  });

  it('keeps the checkout notice while the page data loads again', () => {
    render(
      <MemoryRouter
        initialEntries={['/account/manage-subscription?checkout=success&session_id=cs_test_1']}
      >
        <ManageSubscriptionPageComponent
          currentUser={createCurrentUser('user1')}
          scrollingDisabled={false}
          plans={plans}
          membership={hobbyistMembership}
          loadInProgress
          loadError={null}
          redirectTarget={null}
          redirectError={null}
          onRedirectToStripe={jest.fn(pendingRedirect)}
          onClearRedirect={() => null}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('ManageSubscriptionPage.checkoutSuccess')).toBeInTheDocument();
  });

  it('shows why the plans are missing', () => {
    renderPage({ plans: [], loadError: { code: 'membership-not-configured' } });

    expect(screen.getByRole('alert')).toHaveTextContent('ManageSubscriptionPage.notAvailable');
  });
});

describe('getStripeReturn', () => {
  it('reads where Stripe sent the user back from', () => {
    expect(getStripeReturn('?checkout=success&session_id=cs_test_1')).toEqual({
      type: 'checkout',
      sessionId: 'cs_test_1',
    });
    expect(getStripeReturn('?checkout=cancelled')).toEqual({ type: 'checkout-cancelled' });
    expect(getStripeReturn('?portal=return')).toEqual({ type: 'portal' });
    expect(getStripeReturn('?checkout=success')).toBeNull();
    expect(getStripeReturn('')).toBeNull();
  });
});
