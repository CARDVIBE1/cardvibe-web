const { serverOnlyTransitionError } = require('./serverOnlyTransitions');

describe('serverOnlyTransitionError', () => {
  it('refuses vouch transitions on the generic privileged endpoints', () => {
    [
      'transition/vouch-1-by-customer',
      'transition/vouch-2-by-customer',
      'transition/vouch-1-by-provider',
      'transition/vouch-2-by-provider',
    ].forEach(transition => {
      const error = serverOnlyTransitionError({ transition });
      expect(error).toBeInstanceOf(Error);
      expect(error.status).toBe(403);
    });
  });

  it("refuses the deal's server-only transitions and starting a deal", () => {
    [
      'transition/propose',
      'transition/propose-after-inquiry',
      'transition/counter-by-provider',
      'transition/counter-by-customer',
      'transition/accept',
      'transition/accept-counter',
    ].forEach(transition => {
      expect(serverOnlyTransitionError({ transition })).not.toBeNull();
    });
    expect(
      serverOnlyTransitionError({
        transition: 'transition/inquire',
        processAlias: 'cardvibe-deal/release-1',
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
