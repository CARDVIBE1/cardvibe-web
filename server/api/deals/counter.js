const { counter, DealError, BAD_REQUEST } = require('../../services/deals');
const { dealEndpoint, idParam } = require('./endpoint');

// POST /api/deals/:id/counter { terms, message? }: the member whose turn it is replies with new terms.
module.exports = dealEndpoint('deal-counter', ({ req, currentUser, sdk, trustedSdk }) => {
  const transactionId = idParam(req.params.id);
  if (!transactionId) {
    throw new DealError(BAD_REQUEST, 400);
  }
  return counter({
    sdk,
    trustedSdk,
    currentUser,
    transactionId,
    terms: req.body?.terms,
    message: req.body?.message,
  });
});
