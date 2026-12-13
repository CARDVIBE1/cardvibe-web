const { requestChanges, TradeError, BAD_REQUEST } = require('../../services/trades');
const { tradeEndpoint, idParam } = require('./endpoint');

// POST /api/trades/:id/request-changes { requestedListingId? }: the owner asks for a different
// card, optionally one of the requester's. Answers { transactionId }.
module.exports = tradeEndpoint('trade-request-changes', ({ req, currentUser, sdk, trustedSdk }) => {
  const transactionId = idParam(req.params.id);
  const raw = req.body?.requestedListingId;
  const requestedListingId = raw == null ? null : idParam(raw);
  if (!transactionId || (raw != null && !requestedListingId)) {
    throw new TradeError(BAD_REQUEST, 400);
  }
  return requestChanges({ sdk, trustedSdk, currentUser, transactionId, requestedListingId });
});
