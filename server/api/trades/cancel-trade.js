const { cancelTrade, TradeError, BAD_REQUEST } = require('../../services/trades');
const { tradeEndpoint, idParam } = require('./endpoint');

// POST /api/trades/:id/cancel: cancels an accepted trade whose cards weren't both sent, 7 days
// after acceptance. Answers { cancelled, notVouchRecorded }.
module.exports = tradeEndpoint(
  'trade-cancel',
  ({ req, currentUser }) => {
    const transactionId = idParam(req.params.id);
    if (!transactionId) {
      throw new TradeError(BAD_REQUEST, 400);
    }
    return cancelTrade({ currentUser, transactionId });
  },
  { trusted: false }
);
