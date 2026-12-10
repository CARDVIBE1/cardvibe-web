const log = require('../../log');
const { AuctionError, placeBid } = require('../../services/auction');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// POST /api/auctions/bid { listingId, amount }: places the logged-in member's bid. `amount` is in
// subunits of the listing's currency. Answers { transactionId, auction, bidderKey } (the
// listing's new auction metadata and the bidder's key in it), or { code, ...details } when the
// bid can't be placed.
module.exports = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { listingId, amount } = req.body || {};
  if (typeof listingId !== 'string' || !UUID_PATTERN.test(listingId) || !Number.isInteger(amount)) {
    res.status(400).json({ code: 'auction-bad-request' });
    return;
  }

  try {
    const result = await placeBid({ req, res, currentUser: req.currentUser, listingId, amount });
    res.status(200).json(result);
  } catch (e) {
    if (e instanceof AuctionError) {
      res.status(e.status).json({ code: e.code, ...e.details });
    } else {
      log.error(e, 'auction-bid-failed', { listingId });
      res.status(500).json({ code: 'auction-failed' });
    }
  }
};
