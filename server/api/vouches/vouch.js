const { jsonEndpoint } = require('../../api-util/jsonEndpoint');
const { getSdk, getTrustedSdk, createCookieTokenStore } = require('../../api-util/sdk');
const { recordVouch, VouchError, BAD_REQUEST, VOUCH_VALUES } = require('../../services/vouches');
const { idParam } = require('../trades/endpoint');

// POST /api/vouches { transactionId, value: 'vouch' | 'not-vouch' }: the current user vouches or
// doesn't vouch for the other member of the transaction. Answers { transactionId, value }.
module.exports = jsonEndpoint(
  { name: 'vouch', isDomainError: e => e instanceof VouchError, fallbackCode: 'vouch-failed' },
  async ({ req, res, currentUser }) => {
    const transactionId = idParam(req.body?.transactionId);
    const value = req.body?.value;
    if (!transactionId || !VOUCH_VALUES.includes(value)) {
      throw new VouchError(BAD_REQUEST, 400);
    }
    const tokenStore = createCookieTokenStore(req, res);
    const sdk = getSdk(req, res, tokenStore);
    const trustedSdk = await getTrustedSdk(req, res, tokenStore);
    return recordVouch({ sdk, trustedSdk, currentUser, transactionId, value });
  }
);
