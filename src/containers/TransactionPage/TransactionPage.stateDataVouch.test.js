import { getProcess } from '../../transactions/transaction';
import { getStateData } from './TransactionPage.stateData';

const intl = { formatMessage: ({ id }) => id };

const tx = (processName, lastTransition) => ({
  id: { uuid: 'tx-1' },
  type: 'transaction',
  attributes: { processName, lastTransition, transitions: [] },
  listing: { attributes: { publicData: {} } },
});

const stateDataFor = (processName, lastTransition, transactionRole, onVouch = jest.fn()) =>
  getStateData(
    {
      transaction: tx(processName, lastTransition),
      transactionRole,
      intl,
      onTransition: jest.fn(),
      onVouch,
      sendVouchInProgress: false,
      sendVouchError: null,
    },
    getProcess(processName)
  );

describe.each(['default-purchase', 'cardvibe-auction'])('vouches in %s', processName => {
  it('offers Vouch and Not vouch to both members once the order completes', () => {
    ['customer', 'provider'].forEach(role => {
      const onVouch = jest.fn();
      const data = stateDataFor(processName, 'transition/auto-complete', role, onVouch);
      expect(data.showActionButtons).toBe(true);
      expect(data.primaryButtonProps.buttonText).toBe('TransactionPage.CardVibe.vouchButton');
      expect(data.secondaryButtonProps.buttonText).toBe('TransactionPage.CardVibe.notVouchButton');
      data.primaryButtonProps.onAction();
      data.secondaryButtonProps.onAction();
      expect(onVouch.mock.calls).toEqual([['vouch'], ['not-vouch']]);
      // No review links or written reviews
      expect(data.showReviewAsFirstLink).toBeUndefined();
    });
  });

  it('lets the other member vouch after the first vouch, and not the one who vouched', () => {
    const afterSeller = 'transition/vouch-1-by-provider';
    expect(stateDataFor(processName, afterSeller, 'customer').showActionButtons).toBe(true);
    expect(stateDataFor(processName, afterSeller, 'provider').showActionButtons).toBeFalsy();

    const afterBuyer = 'transition/vouch-1-by-customer';
    expect(stateDataFor(processName, afterBuyer, 'provider').showActionButtons).toBe(true);
    expect(stateDataFor(processName, afterBuyer, 'customer').showActionButtons).toBeFalsy();
  });

  it('has no buttons once both vouched or the window closed', () => {
    [
      'transition/vouch-2-by-customer',
      'transition/vouch-2-by-provider',
      'transition/expire-vouch-period',
    ].forEach(lastTransition => {
      ['customer', 'provider'].forEach(role => {
        expect(stateDataFor(processName, lastTransition, role).showActionButtons).toBeFalsy();
      });
    });
  });

  it('keeps the dispute for the buyer after the seller marks the card sent', () => {
    const data = stateDataFor(processName, 'transition/mark-delivered', 'customer');
    expect(data.showDispute).toBe(true);
  });
});

describe('trades', () => {
  it('hide the template buttons and price breakdown: the trade section has its own', () => {
    const data = stateDataFor('cardvibe-trade', 'transition/request-trade', 'provider');
    expect(data.processState).toBe('requested');
    expect(data.showActionButtons).toBe(false);
    expect(data.showBreakDown).toBe(false);
  });
});
