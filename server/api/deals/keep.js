const { keepDeal, DealError, BAD_REQUEST } = require('../../services/deals');
const { dealEndpoint, idParam } = require('./endpoint');

// POST /api/deals/:id/keep: takes back the member's request to cancel.
module.exports = dealEndpoint(
  'deal-keep',
  ({ req, currentUser, sdk }) => {
    const transactionId = idParam(req.params.id);
    if (!transactionId) {
      throw new DealError(BAD_REQUEST, 400);
    }
    return keepDeal({ sdk, currentUser, transactionId });
  },
  { trusted: false }
);
