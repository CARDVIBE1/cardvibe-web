const { markSent, DealError, BAD_REQUEST } = require('../../services/deals');
const { dealEndpoint, idParam } = require('./endpoint');

// POST /api/deals/:id/sent { tracking? }: the member marks their side sent.
module.exports = dealEndpoint(
  'deal-mark-sent',
  ({ req, currentUser, sdk }) => {
    const transactionId = idParam(req.params.id);
    if (!transactionId) {
      throw new DealError(BAD_REQUEST, 400);
    }
    return markSent({ sdk, currentUser, transactionId, tracking: req.body?.tracking });
  },
  { trusted: false }
);
