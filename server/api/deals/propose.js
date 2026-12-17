const { propose, DealError, BAD_REQUEST } = require('../../services/deals');
const { dealEndpoint, idParam } = require('./endpoint');

// POST /api/deals { listingId, terms, message?, transactionId? }: the current user makes an offer
// on another member's card (see services/deals/terms.js). With transactionId, in their
// conversation about the card. Answers { transactionId }.
module.exports = dealEndpoint('deal-propose', ({ req, currentUser, sdk, trustedSdk }) => {
  const listingId = idParam(req.body?.listingId);
  const inquiryId = req.body?.transactionId == null ? null : idParam(req.body.transactionId);
  if (!listingId || (req.body?.transactionId != null && !inquiryId)) {
    throw new DealError(BAD_REQUEST, 400);
  }
  const { terms, message } = req.body;
  return propose({
    sdk,
    trustedSdk,
    currentUser,
    listingId,
    terms,
    message,
    transactionId: inquiryId,
  });
});
