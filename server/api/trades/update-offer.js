const { updateOffer, TradeError, BAD_REQUEST } = require('../../services/trades');
const { tradeEndpoint, idParam } = require('./endpoint');

// POST /api/trades/:id/offer { offeredListingId }: the requester offers another of their cards.
// Answers { transactionId }.
module.exports = tradeEndpoint('trade-update-offer', ({ req, currentUser, sdk, trustedSdk }) => {
  const transactionId = idParam(req.params.id);
  const offeredListingId = idParam(req.body?.offeredListingId);
  if (!transactionId || !offeredListingId) {
    throw new TradeError(BAD_REQUEST, 400);
  }
  return updateOffer({ sdk, trustedSdk, currentUser, transactionId, offeredListingId });
});
