/**
 * CardVibe deals: buying a card, a cash offer, a card swap, or a swap with cash. No money moves
 * through CardVibe and there's no shipping integration: members arrange payment and postage in
 * the conversation, both confirm what they received, then vouch. Auction wins complete the same
 * way.
 *
 *   processes.js   - process names, transitions and the server's view of their states
 *   terms.js       - reading and checking a deal's terms (no API calls)
 *   cards.js       - reading cards and deals from API responses
 *   holds.js       - holding cards (their stock) for accepted deals, and releasing them
 *   negotiation.js - offer, reply with new terms, accept
 *   completion.js  - mark sent, report a problem, cancel
 *   jobs.js        - releasing the cards of deals cancelled in Console
 */
const sharetribe = require('../sharetribe');
const negotiation = require('./negotiation');
const completion = require('./completion');
const processes = require('./processes');
const errors = require('./errors');
const { startDealJob } = require('./jobs');

const isConfigured = () => sharetribe.isIntegrationApiConfigured();

/**
 * Deal transitions that only go through /api/deals. This refuses them in the template's generic
 * privileged endpoints.
 *
 * @param {string} transition
 * @returns {boolean}
 */
const isServerOnlyDealTransition = transition =>
  processes.SERVER_ONLY_TRANSITIONS.includes(transition);

module.exports = {
  isConfigured,
  propose: negotiation.propose,
  counter: negotiation.counter,
  accept: negotiation.accept,
  markSent: completion.markSent,
  reportProblem: completion.reportProblem,
  cancelDeal: completion.cancelDeal,
  keepDeal: completion.keepDeal,
  startDealJob,
  isServerOnlyDealTransition,
  DEAL_PROCESS: processes.DEAL_PROCESS,
  ...errors,
};
