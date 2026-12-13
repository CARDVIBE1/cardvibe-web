const { isVouchTransition } = require('../services/vouches');
const { isServerOnlyTradeTransition, TRADE_PROCESS } = require('../services/trades');

/**
 * Vouches and trades have their own endpoints, which check who may do what. The template's
 * generic privileged endpoints (/api/initiate-privileged and /api/transition-privileged) refuse
 * their transitions and the trade process, so a browser can't skip those checks.
 *
 * @param {Object} bodyParams { transition, processAlias? }
 * @returns {Error|null} A 403 error in the shape handleError sends, or null when allowed
 */
const serverOnlyTransitionError = bodyParams => {
  const transition = bodyParams?.transition;
  const processAlias = bodyParams?.processAlias;
  const refused =
    isVouchTransition(transition) ||
    isServerOnlyTradeTransition(transition) ||
    (typeof processAlias === 'string' && processAlias.startsWith(`${TRADE_PROCESS}/`));
  if (!refused) {
    return null;
  }
  const message = 'This transition goes through its own endpoint.';
  return Object.assign(new Error(message), { status: 403, statusText: message, data: {} });
};

module.exports = { serverOnlyTransitionError };
