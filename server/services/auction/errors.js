/**
 * A known auction error. The bid endpoint sends `code` (and `details`) to the browser, which
 * shows a message for each code.
 *
 * Codes: auction-bad-request, auction-not-found, auction-own-listing, auction-not-started,
 * auction-ended, auction-already-highest, auction-bid-too-low, auction-no-permission
 */
class AuctionError extends Error {
  /**
   * @param {string} code
   * @param {number} status HTTP status
   * @param {Object} [details] Sent to the browser with the code, e.g. { minimumBid, auction }
   */
  constructor(code, status, details = {}) {
    super(code);
    this.name = 'AuctionError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/**
 * An error in the shape the template's handleError sends to the browser as is.
 *
 * @param {number} status
 * @param {string} message
 * @returns {Error}
 */
const apiError = (status, message) =>
  Object.assign(new Error(message), { status, statusText: message, data: {} });

module.exports = { AuctionError, apiError };
