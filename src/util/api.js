// These helpers are calling this template's own server-side routes
// so, they are not directly calling Marketplace API or Integration API.
// You can find these api endpoints from 'server/api/...' directory

import appSettings from '../config/settings';
import { types as sdkTypes, transit } from './sdkLoader';
import Decimal from 'decimal.js';

export const apiBaseUrl = marketplaceRootURL => {
  const port = process.env.REACT_APP_DEV_API_SERVER_PORT;
  const useDevApiServer = process.env.NODE_ENV === 'development' && !!port;

  // In development, the dev API server is running in a different port
  if (useDevApiServer) {
    return `http://localhost:${port}`;
  }

  // Otherwise, use the given marketplaceRootURL parameter or the same domain and port as the frontend
  return marketplaceRootURL ? marketplaceRootURL.replace(/\/$/, '') : `${window.location.origin}`;
};

// Application type handlers for JS SDK.
//
// NOTE: keep in sync with `typeHandlers` in `server/api-util/sdk.js`
export const typeHandlers = [
  // Use Decimal type instead of SDK's BigDecimal.
  {
    type: sdkTypes.BigDecimal,
    customType: Decimal,
    writer: v => new sdkTypes.BigDecimal(v.toString()),
    reader: v => new Decimal(v.value),
  },
];

const serialize = data => {
  return transit.write(data, { typeHandlers, verbose: appSettings.sdk.transitVerbose });
};

const deserialize = str => {
  return transit.read(str, { typeHandlers });
};

const methods = {
  POST: 'POST',
  GET: 'GET',
  PUT: 'PUT',
  PATCH: 'PATCH',
  DELETE: 'DELETE',
};

// If server/api returns data from SDK, you should set Content-Type to 'application/transit+json'
const request = (path, options = {}) => {
  const url = `${apiBaseUrl()}${path}`;
  const { credentials, headers, body, ...rest } = options;

  // If headers are not set, we assume that the body should be serialized as transit format.
  const shouldSerializeBody =
    (!headers || headers['Content-Type'] === 'application/transit+json') && body;
  const bodyMaybe = shouldSerializeBody ? { body: serialize(body) } : {};

  const fetchOptions = {
    credentials: credentials || 'include',
    // Since server/api mostly talks to Marketplace API using SDK,
    // we default to 'application/transit+json' as content type (as SDK uses transit).
    headers: headers || { 'Content-Type': 'application/transit+json' },
    ...bodyMaybe,
    ...rest,
  };

  return window.fetch(url, fetchOptions).then(res => {
    const contentTypeHeader = res.headers.get('Content-Type');
    const contentType = contentTypeHeader ? contentTypeHeader.split(';')[0] : null;

    if (res.status >= 400) {
      return res.json().then(data => {
        let e = new Error();
        e = Object.assign(e, data);

        throw e;
      });
    }
    if (contentType === 'application/transit+json') {
      return res.text().then(deserialize);
    } else if (contentType === 'application/json') {
      return res.json();
    }
    return res.text();
  });
};

// Keep the previous parameter order for the post method.
// For now, only POST has own specific function, but you can create more or use request directly.
const post = (path, body, options = {}) => {
  const requestOptions = {
    ...options,
    method: methods.POST,
    body,
  };

  return request(path, requestOptions);
};

// Fetch transaction line items from the local API endpoint.
//
// See `server/api/transaction-line-items.js` to see what data should
// be sent in the body.
export const transactionLineItems = body => {
  return post('/api/transaction-line-items', body);
};

// Initiate a privileged transaction.
//
// With privileged transitions, the transactions need to be created
// from the backend. This endpoint enables sending the order data to
// the local backend, and passing that to the Marketplace API.
//
// See `server/api/initiate-privileged.js` to see what data should be
// sent in the body.
export const initiatePrivileged = body => {
  return post('/api/initiate-privileged', body);
};

// Transition a transaction with a privileged transition.
//
// This is similar to the `initiatePrivileged` above. It will use the
// backend for the transition. The backend endpoint will add the
// payment line items to the transition params.
//
// See `server/api/transition-privileged.js` to see what data should
// be sent in the body.
export const transitionPrivileged = body => {
  return post('/api/transition-privileged', body);
};

// Create user with identity provider (e.g. Facebook or Google)
//
// If loginWithIdp api call fails and user can't authenticate to Marketplace API with idp
// we will show option to create a new user with idp.
// For that user needs to confirm data fetched from the idp.
// After the confirmation, this endpoint is called to create a new user with confirmed data.
//
// See `server/api/auth/createUserWithIdp.js` to see what data should
// be sent in the body.
export const createUserWithIdp = body => {
  return post('/api/auth/create-user-with-idp', body);
};

// Check if user can be deleted and then delete the user. Endpoint logic
// must be modified to accommodate the transaction processes used in
// the marketplace.
export const deleteUserAccount = body => {
  return post('/api/delete-account', body);
};

// Memberships (Stripe Billing). See server/api/membership/.
//
// The plans, and the current user's membership as it is in Stripe right now.
export const fetchMembership = () => {
  return request('/api/membership', { method: methods.GET });
};

// Brings the current user's membership up to date with Stripe when Stripe sends them back.
// body: { sessionId } after Checkout, {} after the billing portal.
export const syncMembership = body => {
  return post('/api/membership/sync', body);
};

// Stripe Checkout URL for a new membership. body: { planId }
export const createMembershipCheckout = body => {
  return post('/api/membership/checkout', body);
};

// Stripe customer portal URL. body: { planId? } (opens the portal on changing to that plan)
export const createMembershipBillingPortal = body => {
  return post('/api/membership/billing-portal', body);
};

// Place a bid on an auction listing: { listingId, amount } with the amount in subunits.
// Answers { transactionId, auction, bidderKey }. When the bid can't be placed, the error has a
// `code` (see server/api/auctions/place-bid.js) and, for some codes, the auction's current state.
export const placeAuctionBid = body => {
  return post('/api/auctions/bid', body);
};

// CardVibe vouches: { transactionId, value: 'vouch' | 'not-vouch' }. The server makes the vouch
// transition and refreshes the other member's vouch count (server/api/vouches/vouch.js).
export const vouchTransaction = body => {
  return post('/api/vouches', body);
};

// CardVibe trades (server/api/trades). Errors carry a `code`, see server/services/trades/errors.js.
// Propose a trade: { listingId, offeredListingId, message }. Answers { transactionId }.
export const requestTrade = ({ listingId, offeredListingId, message }) => {
  return post('/api/trades', { listingId, offeredListingId, message });
};

// Owner asks for a different card, optionally one of the proposer's: { transactionId, requestedListingId }
export const requestTradeChanges = ({ transactionId, requestedListingId }) => {
  return post(`/api/trades/${transactionId}/request-changes`, {
    requestedListingId: requestedListingId || null,
  });
};

// Proposer offers another card after a change request: { transactionId, offeredListingId }
export const updateTradeOffer = ({ transactionId, offeredListingId }) => {
  return post(`/api/trades/${transactionId}/offer`, { offeredListingId });
};

// Owner accepts: both cards are held. { transactionId }
export const acceptTrade = ({ transactionId }) => {
  return post(`/api/trades/${transactionId}/accept`, {});
};

// Either member cancels an accepted trade after 7 days if a card wasn't sent. { transactionId }
export const cancelTrade = ({ transactionId }) => {
  return post(`/api/trades/${transactionId}/cancel`, {});
};
