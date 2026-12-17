const { isVouchTransition } = require('../services/vouches');
const { isServerOnlyDealTransition, DEAL_PROCESS } = require('../services/deals');

/**
 * Vouches and deals have their own endpoints, which check who may do what. The template's
 * generic privileged endpoints (/api/initiate-privileged and /api/transition-privileged) refuse
 * their transitions and the deal process, so a browser can't skip those checks.
 *
 * @param {Object} bodyParams { transition, processAlias? }
 * @returns {Error|null} A 403 error in the shape handleError sends, or null when allowed
 */
const serverOnlyTransitionError = bodyParams => {
  const transition = bodyParams?.transition;
  const processAlias = bodyParams?.processAlias;
  const refused =
    isVouchTransition(transition) ||
    isServerOnlyDealTransition(transition) ||
    (typeof processAlias === 'string' && processAlias.startsWith(`${DEAL_PROCESS}/`));
  if (!refused) {
    return null;
  }
  const message = 'This transition goes through its own endpoint.';
  return Object.assign(new Error(message), { status: 403, statusText: message, data: {} });
};

module.exports = { serverOnlyTransitionError };
