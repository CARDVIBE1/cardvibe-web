import { getProcess } from '../../transactions/transaction';
import { getStateData } from './TransactionPage.stateData';

const process = getProcess('cardvibe-auction');

const intl = { formatMessage: ({ id }) => id, formatDate: date => date.toISOString() };

const bidTx = lastTransition => ({
  id: { uuid: 'tx-1' },
  type: 'transaction',
  attributes: {
    processName: 'cardvibe-auction',
    lastTransition,
    lastTransitionedAt: new Date('2026-12-10T10:00:00.000Z'),
    transitions: [],
  },
  listing: { attributes: { publicData: {} } },
});

const stateDataFor = (lastTransition, transactionRole) =>
  getStateData(
    {
      transaction: bidTx(lastTransition),
      transactionRole,
      intl,
      onTransition: jest.fn(),
      onVouch: jest.fn(),
    },
    process
  );

describe('auction transaction states', () => {
  it('shows how a bid went, with no payment buttons', () => {
    [
      ['transition/place-bid', 'bid-placed'],
      ['transition/supersede-bid', 'bid-superseded'],
      ['transition/decline-bid', 'bid-declined'],
    ].forEach(([lastTransition, state]) => {
      const data = stateDataFor(lastTransition, 'customer');
      expect(data.processState).toBe(state);
      expect(data.showExtraInfo).toBe(true);
      expect(data.showActionButtons).toBeFalsy();
    });
  });

  it('hands the winning bid to the deal section: no checkout', () => {
    ['customer', 'provider'].forEach(role => {
      const data = stateDataFor('transition/accept-bid', role);
      expect(data.processState).toBe('bid-accepted');
      expect(data.showActionButtons).toBeFalsy();
      expect(data.primaryButtonProps).toBeUndefined();
      expect(data.showBreakDown).toBe(false);
    });
  });

  it('puts a deal with a reported problem on hold, without buttons', () => {
    const data = stateDataFor('transition/operator-dispute', 'customer');
    expect(data.processState).toBe('disputed');
    expect(data.showActionButtons).toBeFalsy();
  });
});
