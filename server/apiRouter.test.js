// Loads the API router with every controller it requires, so a missing or renamed module fails
// here instead of crashing the server at start-up.
describe('apiRouter', () => {
  it('loads every endpoint module', () => {
    process.env.REACT_APP_MARKETPLACE_ROOT_URL =
      process.env.REACT_APP_MARKETPLACE_ROOT_URL || 'http://localhost:3000';
    expect(() => require('./apiRouter')).not.toThrow();
  });
});
