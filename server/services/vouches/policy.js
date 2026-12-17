/**
 * Which vouch a member can give on a transaction, and where it is kept.
 *
 * Deals (cardvibe-deal) and auction wins (cardvibe-auction): once both members confirmed what
 * they received (or the team completed the deal), each vouches (+1) or not vouches (-1) for the
 * other, once, within 21 days. Sales on default-purchase and auctions from before CardVibe
 * stopped taking payments (auto-complete) work the same way.
 */
const PURCHASE_PROCESS = 'default-purchase';
const AUCTION_PROCESS = 'cardvibe-auction';
const DEAL_PROCESS = 'cardvibe-deal';

const VOUCH = 'vouch';
const NOT_VOUCH = 'not-vouch';
const VOUCH_VALUES = [VOUCH, NOT_VOUCH];

const CUSTOMER = 'customer';
const PROVIDER = 'provider';

// The transaction's metadata key that holds a role's vouch (about the other member)
const vouchKey = role => (role === CUSTOMER ? 'vouchByCustomer' : 'vouchByProvider');

// Sales and auctions: [last transition][role] -> the vouch transition that role can make
const FIRST_VOUCH = {
  [CUSTOMER]: 'transition/vouch-1-by-customer',
  [PROVIDER]: 'transition/vouch-1-by-provider',
};
const DEAL_VOUCH_TRANSITIONS = {
  'transition/complete': FIRST_VOUCH,
  'transition/auto-complete': FIRST_VOUCH,
  'transition/vouch-1-by-provider': { [CUSTOMER]: 'transition/vouch-2-by-customer' },
  'transition/vouch-1-by-customer': { [PROVIDER]: 'transition/vouch-2-by-provider' },
};

/**
 * @param {Object} params
 * @param {string} params.processName
 * @param {string} params.lastTransition
 * @param {string} params.role 'customer' or 'provider'
 * @returns {string|null} The transition that records this role's vouch now, or null
 */
const vouchTransition = ({ processName, lastTransition, role }) =>
  [PURCHASE_PROCESS, AUCTION_PROCESS, DEAL_PROCESS].includes(processName)
    ? DEAL_VOUCH_TRANSITIONS[lastTransition]?.[role] || null
    : null;

const VOUCH_TRANSITIONS = [
  'transition/vouch-1-by-customer',
  'transition/vouch-1-by-provider',
  'transition/vouch-2-by-customer',
  'transition/vouch-2-by-provider',
];

// Vouch transitions only go through /api/vouches, which checks them
const isVouchTransition = transition => VOUCH_TRANSITIONS.includes(transition);

module.exports = {
  PURCHASE_PROCESS,
  AUCTION_PROCESS,
  DEAL_PROCESS,
  VOUCH,
  NOT_VOUCH,
  VOUCH_VALUES,
  CUSTOMER,
  PROVIDER,
  vouchKey,
  vouchTransition,
  isVouchTransition,
};
