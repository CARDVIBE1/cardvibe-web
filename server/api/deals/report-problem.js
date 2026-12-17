const { reportProblem, DealError, BAD_REQUEST } = require('../../services/deals');
const { dealEndpoint, idParam } = require('./endpoint');

// POST /api/deals/:id/problem { reason }: the member reports a problem; the deal goes on hold.
module.exports = dealEndpoint(
  'deal-report-problem',
  ({ req, currentUser, sdk }) => {
    const transactionId = idParam(req.params.id);
    if (!transactionId) {
      throw new DealError(BAD_REQUEST, 400);
    }
    return reportProblem({ sdk, currentUser, transactionId, reason: req.body?.reason });
  },
  { trusted: false }
);
