import React, { useState } from 'react';
import classNames from 'classnames';

// Import configs and util modules
import { FormattedMessage } from '../../../../util/reactIntl';
import { LISTING_STATE_DRAFT } from '../../../../util/types';
import {
  getAuction,
  AUCTION_PHASE_ENDED,
  AUCTION_DURATIONS_SECONDS,
  DEFAULT_AUCTION_DURATION_SECONDS,
} from '../../../../util/auction';

// Import shared components
import { H3, ListingLink } from '../../../../components';

// Import modules from this directory
import EditListingAuctionForm, {
  fromDateTimeInputValue,
  toDateTimeInputValue,
  endsAtOf,
  KEEP_END,
} from './EditListingAuctionForm';
import css from './EditListingAuctionPanel.module.css';

const FIVE_MINUTES_MS = 5 * 60 * 1000;

const getInitialValues = listing => {
  const { price, publicData } = listing?.attributes || {};
  const { auctionStartsAt, auctionEndsAt } = publicData || {};
  // A new auction starts now (rounded up to the next 5 minutes) unless the seller picks a time
  const nextFiveMinutes = Math.ceil(Date.now() / FIVE_MINUTES_MS) * FIVE_MINUTES_MS;
  // An auction that already has times keeps its end unless the seller picks a duration
  const hasTimes = Number.isInteger(auctionStartsAt) && Number.isInteger(auctionEndsAt);
  const savedDuration = hasTimes ? auctionEndsAt - auctionStartsAt : null;
  const duration = !hasTimes
    ? `${DEFAULT_AUCTION_DURATION_SECONDS}`
    : AUCTION_DURATIONS_SECONDS.includes(savedDuration)
    ? `${savedDuration}`
    : KEEP_END;
  return {
    price,
    startsAt: toDateTimeInputValue(
      Number.isInteger(auctionStartsAt) ? auctionStartsAt : Math.floor(nextFiveMinutes / 1000)
    ),
    duration,
  };
};

/**
 * The Auction tab of the listing wizard: the starting price, when the auction starts and how
 * long it runs (24 hours, 3, 5 or 7 days; 3 days by default). Once bids are placed, these can't change until the auction has ended; then the seller
 * can set new times to run it again.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className]
 * @param {Object} props.listing own listing
 * @param {string} props.marketplaceCurrency
 * @param {number} props.listingMinimumPriceSubUnits
 * @param {boolean} props.disabled
 * @param {boolean} props.ready
 * @param {Function} props.onSubmit
 * @param {string} props.submitButtonText
 * @param {boolean} props.panelUpdated
 * @param {boolean} props.updateInProgress
 * @param {Object} props.errors
 * @returns {JSX.Element}
 */
const EditListingAuctionPanel = props => {
  const [initialValues, setInitialValues] = useState(() => getInitialValues(props.listing));
  const {
    className,
    listing,
    marketplaceCurrency,
    listingMinimumPriceSubUnits,
    disabled,
    ready,
    onSubmit,
    submitButtonText,
    panelUpdated,
    updateInProgress,
    errors,
    updatePageTitle: UpdatePageTitle,
    intl,
  } = props;

  const isPublished = listing?.id && listing?.attributes?.state !== LISTING_STATE_DRAFT;
  const auction = getAuction(listing);
  const isLocked = auction.bidCount > 0 && auction.phase !== AUCTION_PHASE_ENDED;

  const panelHeadingProps = isPublished
    ? {
        id: 'EditListingAuctionPanel.title',
        values: { listingTitle: <ListingLink listing={listing} />, lineBreak: <br /> },
        messageProps: { listingTitle: listing.attributes.title },
      }
    : {
        id: 'EditListingAuctionPanel.createListingTitle',
        values: { lineBreak: <br /> },
        messageProps: {},
      };

  return (
    <main className={classNames(css.root, className)}>
      <UpdatePageTitle
        panelHeading={intl.formatMessage(
          { id: panelHeadingProps.id },
          { ...panelHeadingProps.messageProps }
        )}
      />
      <H3 as="h1">
        <FormattedMessage id={panelHeadingProps.id} values={{ ...panelHeadingProps.values }} />
      </H3>
      <EditListingAuctionForm
        className={css.form}
        initialValues={initialValues}
        onSubmit={values => {
          const { price, startsAt } = values;
          const savedEndsAt = listing?.attributes?.publicData?.auctionEndsAt;
          const updateValues = {
            price,
            publicData: {
              auctionStartsAt: fromDateTimeInputValue(startsAt),
              auctionEndsAt: endsAtOf(values, Number.isInteger(savedEndsAt) ? savedEndsAt : null),
            },
          };
          // Keep the submitted values in the form while the listing is saved
          setInitialValues(values);
          onSubmit(updateValues);
        }}
        marketplaceCurrency={marketplaceCurrency}
        listingMinimumPriceSubUnits={listingMinimumPriceSubUnits}
        isLocked={isLocked}
        savedEndsAt={
          Number.isInteger(listing?.attributes?.publicData?.auctionEndsAt)
            ? listing.attributes.publicData.auctionEndsAt
            : null
        }
        saveActionMsg={submitButtonText}
        disabled={disabled}
        ready={ready}
        updated={panelUpdated}
        updateInProgress={updateInProgress}
        fetchErrors={errors}
      />
    </main>
  );
};

export default EditListingAuctionPanel;
