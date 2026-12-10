import { getProcess } from '../../transactions/transaction';
import { getStateData } from './TransactionPage.stateData';

const process = getProcess('cardvibe-auction');

const intl = {
  formatMessage: ({ id }) => id,
  formatDate: date => date.toISOString(),
};

const acceptedAt = new Date('2026-12-10T10:00:00.000Z');

const wonBid = (publicData = { shippingEnabled: true, pickupEnabled: true }) => ({
  id: { uuid: 'tx-1' },
  type: 'transaction',
  attributes: {
    processName: 'cardvibe-auction',
    lastTransition: 'transition/accept-bid',
    lastTransitionedAt: acceptedAt,
    transitions: [],
  },
  listing: { attributes: { publicData } },
});

const stateDataFor = (transaction, transactionRole, onCheckoutRedirect = jest.fn()) =>
  getStateData(
    {
      transaction,
      transactionRole,
      intl,
      onCheckoutRedirect,
      onTransition: jest.fn(),
      transitionInProgress: null,
      transitionError: null,
    },
    process
  );

describe('auction transaction states', () => {
  it('lets the winner pay with shipping or pickup, before the 48-hour deadline', () => {
    const onCheckoutRedirect = jest.fn();
    const stateData = stateDataFor(wonBid(), 'customer', onCheckoutRedirect);

    expect(stateData.processState).toBe('bid-accepted');
    expect(stateData.extraInfoValues).toEqual({ deadline: '2026-12-12T10:00:00.000Z' });
    expect(stateData.primaryButtonProps.buttonText).toBe(
      'TransactionPage.cardvibe-auction.customer.transition-request-payment.actionButtonShipping'
    );
    expect(stateData.secondaryButtonProps.buttonText).toBe(
      'TransactionPage.cardvibe-auction.customer.transition-request-payment.actionButtonPickup'
    );

    stateData.primaryButtonProps.onAction();
    stateData.secondaryButtonProps.onAction();
    expect(onCheckoutRedirect.mock.calls).toEqual([
      [{ deliveryMethod: 'shipping' }],
      [{ deliveryMethod: 'pickup' }],
    ]);
  });

  it('has one pay button when the seller offers one delivery method', () => {
    const onCheckoutRedirect = jest.fn();
    const stateData = stateDataFor(
      wonBid({ shippingEnabled: false, pickupEnabled: true }),
      'customer',
      onCheckoutRedirect
    );

    expect(stateData.secondaryButtonProps).toBeUndefined();
    stateData.primaryButtonProps.onAction();
    expect(onCheckoutRedirect).toHaveBeenCalledWith({ deliveryMethod: 'pickup' });
  });

  it('shows the seller the deadline without actions', () => {
    const stateData = stateDataFor(wonBid(), 'provider');
    expect(stateData.showActionButtons).toBeFalsy();
    expect(stateData.extraInfoValues).toEqual({ deadline: '2026-12-12T10:00:00.000Z' });
  });
});
