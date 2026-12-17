const { accept, DealError, BAD_REQUEST } = require('../../services/deals');
const { dealEndpoint, idParam } = require('./endpoint');

// POST /api/deals/:id/accept: the member whose turn it is accepts; the cards are held.
module.exports = dealEndpoint('deal-accept', ({ req, currentUser, sdk, trustedSdk }) => {
  const transactionId = idParam(req.params.id);
  if (!transactionId) {
    throw new DealError(BAD_REQUEST, 400);
  }
  return accept({ sdk, trustedSdk, currentUser, transactionId });
});
