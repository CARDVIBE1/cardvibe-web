import { AUCTION_PROCESS_NAME, ITEM } from '../../transactions/transaction';

/**
 * Listing types defined in code instead of Console.
 *
 * Console's listing type editor only offers Sharetribe's own transaction processes, so a listing
 * type on a custom process (like cardvibe-auction) can't be created there. These are added to the
 * listing types from Console and validated the same way. A Console listing type with the same id
 * wins.
 */

export const AUCTION_LISTING_TYPE = 'auction';

export const codeListingTypes = [
  {
    listingType: AUCTION_LISTING_TYPE,
    label: 'Auction',
    transactionType: {
      process: AUCTION_PROCESS_NAME,
      alias: `${AUCTION_PROCESS_NAME}/release-1`,
      unitType: ITEM,
    },
    defaultListingFields: {
      title: true,
      description: true,
      images: true,
      // The price is the starting bid
      price: true,
      stock: false,
      location: false,
      shipping: true,
      pickup: true,
      // The winner pays the seller through Stripe
      payoutDetails: true,
      availability: false,
      files: false,
    },
    imageSettings: { limitImages: false },
    messagingOptions: { fileAttachments: true },
  },
];
