/**
 * Which vouch a member can give on a transaction, and where it is kept.
 *
 * Sales (default-purchase) and auctions (cardvibe-auction): once the deal completes, the buyer
 * and the seller each vouch (+1) or not vouch (-1) for the other, once, within 21 days.
 * Trades (cardvibe-trade): each card has its own transaction; once its sender (the provider)
 * marks it sent, the receiver (the customer) vouches for the sender.
 */
const PURCHASE_PROCESS = 'default-purchase';
const AUCTION_PROCESS = 'cardvibe-auction';
const TRADE_PROCESS = 'cardvibe-trade';

const VOUCH = 'vouch';
const NOT_VOUCH = 'not-vouch';
const VOUCH_VALUES = [VOUCH, NOT_VOUCH];

const CUSTOMER = 'customer';
const PROVIDER = 'provider';

// The transaction's metadata key that holds a role's vouch (about the other member)
const vouchKey = role => (role === CUSTOMER ? 'vouchByCustomer' : 'vouchByProvider');

// Sales and auctions: [last transition][role] -> the vouch transition that role can make
const DEAL_VOUCH_TRANSITIONS = {
  'transition/auto-complete': {
    [CUSTOMER]: 'transition/vouch-1-by-customer',
    [PROVIDER]: 'transition/vouch-1-by-provider',
  },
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
const vouchTransition = ({ processName, lastTransition, role }) => {
  if (processName === TRADE_PROCESS) {
    return lastTransition === 'transition/mark-sent' && role === CUSTOMER
      ? 'transition/vouch'
      : null;
  }
  if (processName === PURCHASE_PROCESS || processName === AUCTION_PROCESS) {
    return DEAL_VOUCH_TRANSITIONS[lastTransition]?.[role] || null;
  }
  return null;
};

const VOUCH_TRANSITIONS = [
  'transition/vouch',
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
  TRADE_PROCESS,
  VOUCH,
  NOT_VOUCH,
  VOUCH_VALUES,
  CUSTOMER,
  PROVIDER,
  vouchKey,
  vouchTransition,
  isVouchTransition,
};
