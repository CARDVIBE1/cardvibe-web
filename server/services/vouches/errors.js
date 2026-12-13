/**
 * A known vouch error: /api/vouches sends { code } to the browser with the status.
 */
class VouchError extends Error {
  constructor(code, status) {
    super(code);
    this.name = 'VouchError';
    this.code = code;
    this.status = status;
  }
}

module.exports = {
  VouchError,
  // The request isn't a transaction id and a vouch or not vouch.
  BAD_REQUEST: 'vouch-bad-request',
  // No such transaction, or the member isn't part of it.
  NOT_FOUND: 'vouch-not-found',
  // The member can't vouch on this transaction now: not yet, already done or the time is up.
  NOT_OPEN: 'vouch-not-open',
};
