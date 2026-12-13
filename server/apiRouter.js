/**
 * This file contains server side endpoints that can be used to perform backend
 * tasks that can not be handled in the browser.
 *
 * The endpoints should not clash with the application routes. Therefore, the
 * endpoints are prefixed in the main server where this file is used.
 */

const express = require('express');
const bodyParser = require('body-parser');
const { deserialize } = require('./api-util/sdk');
const middleware = require('./middleware');

const initiateLoginAs = require('./api/initiate-login-as');
const loginAs = require('./api/login-as');
const transactionLineItems = require('./api/transaction-line-items');
const initiatePrivileged = require('./api/initiate-privileged');
const transitionPrivileged = require('./api/transition-privileged');
const deleteAccount = require('./api/delete-account');
const getMembership = require('./api/membership/get-membership');
const syncMembership = require('./api/membership/sync-membership');
const createMembershipCheckout = require('./api/membership/create-checkout-session');
const createMembershipBillingPortal = require('./api/membership/create-billing-portal-session');
const stripeWebhooks = require('./api/stripe/webhooks');
const placeAuctionBid = require('./api/auctions/place-bid');
const recordVouch = require('./api/vouches/vouch');
const requestTrade = require('./api/trades/request-trade');
const requestTradeChanges = require('./api/trades/request-changes');
const updateTradeOffer = require('./api/trades/update-offer');
const acceptTrade = require('./api/trades/accept-trade');
const cancelTrade = require('./api/trades/cancel-trade');

const createUserWithIdp = require('./api/auth/createUserWithIdp');

const { authenticateFacebook, authenticateFacebookCallback } = require('./api/auth/facebook');
const { authenticateGoogle, authenticateGoogleCallback } = require('./api/auth/google');

const router = express.Router();

// ================ API router middleware: ================ //

// Parse Transit body first to a string
router.use(
  bodyParser.text({
    type: 'application/transit+json',
  })
);

// Deserialize Transit body string to JS data
router.use((req, res, next) => {
  if (req.get('Content-Type') === 'application/transit+json' && typeof req.body === 'string') {
    try {
      req.body = deserialize(req.body);
    } catch (e) {
      console.error('Failed to parse request body as Transit:');
      console.error(e);
      res.status(400).send('Invalid Transit in request body.');
      return;
    }
  }
  next();
});

// ================ API router endpoints: ================ //

router.get('/initiate-login-as', initiateLoginAs);
router.get('/login-as', loginAs);
router.post('/transaction-line-items', transactionLineItems);
router.post('/initiate-privileged', initiatePrivileged);
router.post('/transition-privileged', transitionPrivileged);
router.post('/delete-account', deleteAccount);

// Memberships (Stripe Billing)
router.get('/membership', middleware.auth, getMembership);
router.post('/membership/sync', middleware.auth, syncMembership);
router.post('/membership/checkout', middleware.auth, createMembershipCheckout);
router.post('/membership/billing-portal', middleware.auth, createMembershipBillingPortal);

// Auctions: members bid through the server, which checks the bid against the auction
router.post('/auctions/bid', middleware.auth, placeAuctionBid);

// Vouches: +1 / -1 after a sale, auction or trade (see server/services/vouches)
router.post('/vouches', middleware.auth, recordVouch);

// Trades: one card for one card, as two linked transactions (see server/services/trades)
router.post('/trades', middleware.auth, requestTrade);
router.post('/trades/:id/request-changes', middleware.auth, requestTradeChanges);
router.post('/trades/:id/offer', middleware.auth, updateTradeOffer);
router.post('/trades/:id/accept', middleware.auth, acceptTrade);
router.post('/trades/:id/cancel', middleware.auth, cancelTrade);

// Stripe sends its events here. The body stays raw, because the signature is checked against it.
// server/index.js keeps its JSON parser off this path.
router.post(
  '/stripe/webhooks',
  express.raw({ type: 'application/json', limit: '1mb' }),
  stripeWebhooks
);

// Create user with identity provider (e.g. Facebook or Google)
// This endpoint is called to create a new user after user has confirmed
// they want to continue with the data fetched from IdP (e.g. name and email)
router.post('/auth/create-user-with-idp', createUserWithIdp);

// Facebook authentication endpoints

// This endpoint is called when user wants to initiate authenticaiton with Facebook
router.get('/auth/facebook', authenticateFacebook);

// This is the route for callback URL the user is redirected after authenticating
// with Facebook. In this route a Passport.js custom callback is used for calling
// loginWithIdp endpoint in Sharetribe Auth API to authenticate user to the marketplace
router.get('/auth/facebook/callback', authenticateFacebookCallback);

// Google authentication endpoints

// This endpoint is called when user wants to initiate authenticaiton with Google
router.get('/auth/google', authenticateGoogle);

// This is the route for callback URL the user is redirected after authenticating
// with Google. In this route a Passport.js custom callback is used for calling
// loginWithIdp endpoint in Sharetribe Auth API to authenticate user to the marketplace
router.get('/auth/google/callback', authenticateGoogleCallback);

module.exports = router;
