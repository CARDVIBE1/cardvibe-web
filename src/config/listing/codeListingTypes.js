import { AUCTION_PROCESS_NAME, DEAL_PROCESS_NAME, ITEM } from '../../transactions/transaction';

/**
 * Listing types defined in code instead of Console.
 *
 * Console's listing type editor only offers Sharetribe's own transaction processes, so a listing
 * type on a custom process (cardvibe-deal, cardvibe-auction) can't be set up there. These are
 * added to the listing types from Console and validated the same way, and they replace a Console
 * listing type with the same id.
 *
 * No money moves through CardVibe for cards: members settle each deal themselves, so neither type
 * asks for payout details, and postage is arranged between members (no delivery step).
 */

export const SALE_LISTING_TYPE = 'sale';
export const AUCTION_LISTING_TYPE = 'auction';

const commonListingFields = {
  title: true,
  description: true,
  images: true,
  price: true,
  location: false,
  shipping: false,
  pickup: false,
  payoutDetails: false,
  availability: false,
  files: false,
};

export const codeListingTypes = [
  {
    listingType: SALE_LISTING_TYPE,
    label: 'Sale',
    transactionType: {
      process: DEAL_PROCESS_NAME,
      alias: `${DEAL_PROCESS_NAME}/release-1`,
      unitType: ITEM,
    },
    // Several identical copies at one price; copies in agreed deals are held
    stockType: 'multipleItems',
    defaultListingFields: { ...commonListingFields, stock: true },
    imageSettings: { limitImages: false },
    messagingOptions: { fileAttachments: true },
  },
  {
    listingType: AUCTION_LISTING_TYPE,
    label: 'Auction',
    transactionType: {
      process: AUCTION_PROCESS_NAME,
      alias: `${AUCTION_PROCESS_NAME}/release-1`,
      unitType: ITEM,
    },
    defaultListingFields: {
      ...commonListingFields,
      // The price is the starting bid
      stock: false,
    },
    imageSettings: { limitImages: false },
    messagingOptions: { fileAttachments: true },
  },
];
