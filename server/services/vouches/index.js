/**
 * Vouches: CardVibe's member ratings. After a deal each member can vouch (+1) or not vouch (-1)
 * for the other, once, with no text. They replace Sharetribe reviews.
 *
 *   policy.js  - which vouch transition a member can make, and where the answer is kept
 *   tally.js   - counting a member's vouches from transactions
 *   summary.js - saving a member's counts in their profile metadata
 *   record.js  - recording a vouch
 */
const policy = require('./policy');
const errors = require('./errors');
const { recordVouch } = require('./record');
const { refreshVouchSummary } = require('./summary');
const { tallyVouches } = require('./tally');

module.exports = { ...policy, ...errors, recordVouch, refreshVouchSummary, tallyVouches };
