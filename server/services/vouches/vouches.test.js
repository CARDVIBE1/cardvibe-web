jest.mock('../sharetribe');
jest.mock('../../log');

const { types } = require('sharetribe-flex-sdk');
const sharetribe = require('../sharetribe');
const { vouchTransition, isVouchTransition } = require('./policy');
const { tallyVouches } = require('./tally');
const { recordVouch } = require('./record');
const { refreshVouchSummary } = require('./summary');

const BUYER = '00000000-0000-0000-0000-00000000000b';
const SELLER = '00000000-0000-0000-0000-00000000000c';
const TX = '00000000-0000-0000-0000-0000000000a1';

const ref = (type, uuid) => ({ data: { id: { uuid }, type } });
const tx = ({ id = TX, processName = 'default-purchase', lastTransition, metadata = {} }) => ({
  id: new types.UUID(id),
  type: 'transaction',
  attributes: { processName, lastTransition, metadata },
  relationships: { customer: ref('user', BUYER), provider: ref('user', SELLER) },
});

describe('vouch policy', () => {
  it('opens a vouch for both members of a completed sale or auction', () => {
    for (const processName of ['default-purchase', 'cardvibe-auction']) {
      const base = { processName, lastTransition: 'transition/auto-complete' };
      expect(vouchTransition({ ...base, role: 'customer' })).toBe('transition/vouch-1-by-customer');
      expect(vouchTransition({ ...base, role: 'provider' })).toBe('transition/vouch-1-by-provider');
    }
  });

  it('lets only the member who has not vouched answer second', () => {
    const afterBuyer = {
      processName: 'default-purchase',
      lastTransition: 'transition/vouch-1-by-customer',
    };
    expect(vouchTransition({ ...afterBuyer, role: 'customer' })).toBeNull();
    expect(vouchTransition({ ...afterBuyer, role: 'provider' })).toBe(
      'transition/vouch-2-by-provider'
    );
    const afterSeller = {
      processName: 'default-purchase',
      lastTransition: 'transition/vouch-1-by-provider',
    };
    expect(vouchTransition({ ...afterSeller, role: 'provider' })).toBeNull();
    expect(vouchTransition({ ...afterSeller, role: 'customer' })).toBe(
      'transition/vouch-2-by-customer'
    );
  });

  it('keeps vouches closed before a sale completes and after the period ends', () => {
    for (const lastTransition of [
      'transition/confirm-payment',
      'transition/mark-delivered',
      'transition/dispute',
      'transition/vouch-2-by-customer',
      'transition/expire-vouch-period',
    ]) {
      expect(
        vouchTransition({ processName: 'default-purchase', lastTransition, role: 'customer' })
      ).toBeNull();
    }
  });

  it('opens a vouch for both members once a deal or an auction win is complete', () => {
    for (const processName of ['cardvibe-deal', 'cardvibe-auction']) {
      const base = { processName, lastTransition: 'transition/complete' };
      expect(vouchTransition({ ...base, role: 'customer' })).toBe('transition/vouch-1-by-customer');
      expect(vouchTransition({ ...base, role: 'provider' })).toBe('transition/vouch-1-by-provider');
      // Not while only one member confirmed, nor while the deal is on hold
      for (const lastTransition of [
        'transition/accept',
        'transition/confirm-by-customer',
        'transition/operator-dispute',
      ]) {
        expect(vouchTransition({ processName, lastTransition, role: 'customer' })).toBeNull();
      }
    }
  });

  it('ignores other processes', () => {
    expect(
      vouchTransition({
        processName: 'default-inquiry',
        lastTransition: 'transition/auto-complete',
        role: 'customer',
      })
    ).toBeNull();
  });

  it('knows the vouch transitions', () => {
    expect(isVouchTransition('transition/vouch-2-by-provider')).toBe(true);
    expect(isVouchTransition('transition/mark-delivered')).toBe(false);
  });
});

describe('tallyVouches', () => {
  it('counts the vouches about the member from either role', () => {
    const transactions = [
      tx({ metadata: { vouchByCustomer: 'vouch', vouchByProvider: 'not-vouch' } }),
      tx({ metadata: { vouchByCustomer: 'not-vouch' } }),
      tx({ metadata: {} }),
    ];
    expect(tallyVouches(transactions, SELLER)).toEqual({ vouches: 1, notVouches: 1 });
    expect(tallyVouches(transactions, BUYER)).toEqual({ vouches: 0, notVouches: 1 });
  });
});

describe('recordVouch', () => {
  const currentUser = { id: { uuid: BUYER } };
  let sdk;
  let trustedSdk;

  beforeEach(() => {
    jest.resetAllMocks();
    sdk = { transactions: { show: jest.fn() } };
    trustedSdk = { transactions: { transition: jest.fn().mockResolvedValue({}) } };
    sharetribe.queryTransactions.mockResolvedValue({
      data: [tx({ metadata: { vouchByCustomer: 'vouch' } })],
      meta: { totalPages: 1 },
    });
    sharetribe.updateUserMetadata.mockResolvedValue({});
  });

  it('records the vouch on the transaction and recounts the other member', async () => {
    sdk.transactions.show.mockResolvedValue({
      data: { data: tx({ lastTransition: 'transition/auto-complete' }) },
    });
    const result = await recordVouch({
      sdk,
      trustedSdk,
      currentUser,
      transactionId: TX,
      value: 'vouch',
    });

    expect(result).toEqual({ transactionId: TX, value: 'vouch' });
    const [{ transition, params }] = trustedSdk.transactions.transition.mock.calls[0];
    expect(transition).toBe('transition/vouch-1-by-customer');
    expect(params.metadata.vouchByCustomer).toBe('vouch');
    expect(typeof params.metadata.vouchByCustomerAt).toBe('string');
    expect(sharetribe.updateUserMetadata).toHaveBeenCalledWith(SELLER, {
      vouches: { vouches: 1, notVouches: 0 },
    });
  });

  it('refuses when the vouch is not open', async () => {
    sdk.transactions.show.mockResolvedValue({
      data: { data: tx({ lastTransition: 'transition/mark-delivered' }) },
    });
    await expect(
      recordVouch({ sdk, trustedSdk, currentUser, transactionId: TX, value: 'vouch' })
    ).rejects.toMatchObject({ code: 'vouch-not-open', status: 409 });
    expect(trustedSdk.transactions.transition).not.toHaveBeenCalled();
  });

  it('refuses members who are not part of the transaction', async () => {
    sdk.transactions.show.mockResolvedValue({
      data: { data: tx({ lastTransition: 'transition/auto-complete' }) },
    });
    const stranger = { id: { uuid: '00000000-0000-0000-0000-0000000000ff' } };
    await expect(
      recordVouch({ sdk, trustedSdk, currentUser: stranger, transactionId: TX, value: 'vouch' })
    ).rejects.toMatchObject({ code: 'vouch-not-found', status: 404 });
  });

  it('answers not open when the period ended or the other member was faster', async () => {
    sdk.transactions.show.mockResolvedValue({
      data: { data: tx({ lastTransition: 'transition/auto-complete' }) },
    });
    trustedSdk.transactions.transition.mockRejectedValue({ status: 409 });
    await expect(
      recordVouch({ sdk, trustedSdk, currentUser, transactionId: TX, value: 'not-vouch' })
    ).rejects.toMatchObject({ code: 'vouch-not-open' });
  });

  it('keeps the vouch when recounting fails', async () => {
    sdk.transactions.show.mockResolvedValue({
      data: { data: tx({ lastTransition: 'transition/auto-complete' }) },
    });
    sharetribe.updateUserMetadata.mockRejectedValue(new Error('down'));
    await expect(
      recordVouch({ sdk, trustedSdk, currentUser, transactionId: TX, value: 'vouch' })
    ).resolves.toEqual({ transactionId: TX, value: 'vouch' });
  });
});

describe('refreshVouchSummary', () => {
  it('reads every page of the member transactions', async () => {
    jest.resetAllMocks();
    sharetribe.queryTransactions
      .mockResolvedValueOnce({
        data: [tx({ metadata: { vouchByCustomer: 'vouch' } })],
        meta: { totalPages: 2 },
      })
      .mockResolvedValueOnce({
        data: [tx({ metadata: { vouchByCustomer: 'not-vouch' } })],
        meta: { totalPages: 2 },
      });
    sharetribe.updateUserMetadata.mockResolvedValue({});

    await expect(refreshVouchSummary(SELLER)).resolves.toEqual({ vouches: 1, notVouches: 1 });
    expect(sharetribe.queryTransactions).toHaveBeenCalledTimes(2);
    expect(sharetribe.queryTransactions.mock.calls[1][0]).toMatchObject({
      userId: SELLER,
      page: 2,
    });
  });
});
