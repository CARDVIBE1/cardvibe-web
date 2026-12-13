/**
 * CardVibe trades: one card for one card, as two linked transactions (see processes.js). No money
 * moves and there's no shipping integration: each member marks their card sent, and the member
 * who receives it vouches or doesn't vouch for the sender.
 *
 *   processes.js   - process names, transitions and the server's view of their states
 *   entities.js    - reading listings and transactions from API responses
 *   negotiation.js - propose, ask for a different card, offer another card, accept
 *   cancel.js      - cancelling an accepted trade when a card wasn't sent
 */
const sharetribe = require('../sharetribe');
const negotiation = require('./negotiation');
const { cancelTrade } = require('./cancel');
const processes = require('./processes');
const errors = require('./errors');

const isConfigured = () => sharetribe.isIntegrationApiConfigured();

/**
 * Trade transitions only go through /api/trades. This refuses them in the template's generic
 * privileged endpoints.
 *
 * @param {string} transition
 * @returns {boolean}
 */
const isServerOnlyTradeTransition = transition =>
  processes.SERVER_ONLY_TRANSITIONS.includes(transition);

module.exports = {
  isConfigured,
  ...negotiation,
  cancelTrade,
  isServerOnlyTradeTransition,
  TRADE_PROCESS: processes.TRADE_PROCESS,
  ...errors,
};
