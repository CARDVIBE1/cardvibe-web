const { serverOnlyTransitionError } = require('./serverOnlyTransitions');

describe('serverOnlyTransitionError', () => {
  it('refuses vouch transitions on the generic privileged endpoints', () => {
    [
      'transition/vouch-1-by-customer',
      'transition/vouch-2-by-customer',
      'transition/vouch-1-by-provider',
      'transition/vouch-2-by-provider',
      'transition/vouch',
    ].forEach(transition => {
      const error = serverOnlyTransitionError({ transition });
      expect(error).toBeInstanceOf(Error);
      expect(error.status).toBe(403);
    });
  });

  it("refuses the trade's server-only transitions and starting a trade", () => {
    [
      'transition/request-trade',
      'transition/request-changes',
      'transition/update-offer',
      'transition/accept',
      'transition/initiate-return',
    ].forEach(transition => {
      expect(serverOnlyTransitionError({ transition })).not.toBeNull();
    });
    expect(
      serverOnlyTransitionError({
        transition: 'transition/request-payment',
        processAlias: 'cardvibe-trade/release-1',
      })
    ).not.toBeNull();
  });

  it('lets the checkout and other transitions through', () => {
    expect(
      serverOnlyTransitionError({
        transition: 'transition/request-payment',
        processAlias: 'default-purchase/release-1',
      })
    ).toBeNull();
    expect(serverOnlyTransitionError({ transition: 'transition/confirm-payment' })).toBeNull();
    expect(serverOnlyTransitionError({})).toBeNull();
    expect(serverOnlyTransitionError(undefined)).toBeNull();
  });
});
