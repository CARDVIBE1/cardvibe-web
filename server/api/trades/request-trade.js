const { requestTrade, TradeError, BAD_REQUEST } = require('../../services/trades');
const { tradeEndpoint, idParam } = require('./endpoint');

// POST /api/trades { listingId, offeredListingId, message? }: the current user offers one of their
// cards for another member's card. Answers { transactionId }.
module.exports = tradeEndpoint('trade-request', ({ req, currentUser, sdk, trustedSdk }) => {
  const listingId = idParam(req.body?.listingId);
  const offeredListingId = idParam(req.body?.offeredListingId);
  if (!listingId || !offeredListingId) {
    throw new TradeError(BAD_REQUEST, 400);
  }
  const { message } = req.body;
  return requestTrade({ sdk, trustedSdk, currentUser, listingId, offeredListingId, message });
});
