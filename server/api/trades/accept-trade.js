const { acceptTrade, TradeError, BAD_REQUEST } = require('../../services/trades');
const { tradeEndpoint, idParam } = require('./endpoint');

// POST /api/trades/:id/accept: the owner accepts; both cards are held for the trade.
// Answers { transactionId, returnTransactionId }.
module.exports = tradeEndpoint('trade-accept', ({ req, currentUser, sdk, trustedSdk }) => {
  const transactionId = idParam(req.params.id);
  if (!transactionId) {
    throw new TradeError(BAD_REQUEST, 400);
  }
  return acceptTrade({ sdk, trustedSdk, currentUser, transactionId });
});
