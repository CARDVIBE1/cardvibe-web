const { cancelDeal, DealError, BAD_REQUEST } = require('../../services/deals');
const { dealEndpoint, idParam } = require('./endpoint');

// POST /api/deals/:id/cancel: asks to cancel, or agrees when the other member asked. Answers { cancelled }.
module.exports = dealEndpoint(
  'deal-cancel',
  ({ req, currentUser, sdk }) => {
    const transactionId = idParam(req.params.id);
    if (!transactionId) {
      throw new DealError(BAD_REQUEST, 400);
    }
    return cancelDeal({ sdk, currentUser, transactionId });
  },
  { trusted: false }
);
