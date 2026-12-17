import React, { useEffect, useMemo, useState } from 'react';
import { Form as FinalForm } from 'react-final-form';
import { useHistory, useLocation } from 'react-router-dom';
import classNames from 'classnames';

import appSettings from '../../../config/settings';
import { useRouteConfiguration } from '../../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { formatMoney } from '../../../util/currency';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { createResourceLocatorString } from '../../../util/routes';
import * as validators from '../../../util/validators';
import { hasPermissionToInitiateTransactions, isUserAuthorized } from '../../../util/userHelpers';
import {
  NO_ACCESS_PAGE_INITIATE_TRANSACTIONS,
  NO_ACCESS_PAGE_USER_PENDING_APPROVAL,
} from '../../../util/urlHelpers';
import {
  AUCTION_PHASE_ENDED,
  AUCTION_PHASE_LIVE,
  AUCTION_PHASE_UPCOMING,
  MAX_BID_SUBUNITS,
  getAuction,
  listingBidderKey,
  formatAuctionDuration,
} from '../../../util/auction';

import {
  Form,
  FieldCurrencyInput,
  InlineTextButton,
  NamedLink,
  PrimaryButton,
  SecondaryButton,
} from '../../../components';

import css from './AuctionPanel.module.css';

const { Money } = sdkTypes;

// Bids listed before "Show all"
const BIDS_SHOWN = 10;

const DATE_TIME_FORMAT = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
};
const BID_TIME_FORMAT = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' };

const ERROR_MESSAGE_IDS = {
  'auction-bid-too-low': 'AuctionPanel.errorBidTooLow',
  'auction-already-highest': 'AuctionPanel.errorAlreadyHighest',
  'auction-ended': 'AuctionPanel.errorEnded',
  'auction-not-started': 'AuctionPanel.errorNotStarted',
  'auction-own-listing': 'AuctionPanel.errorOwnListing',
  'auction-no-permission': 'AuctionPanel.errorNoPermission',
  'auction-not-found': 'AuctionPanel.errorNotFound',
  'auction-unauthorized': 'AuctionPanel.errorUnauthorized',
};

// The current time, every second until the auction ends
const useAuctionClock = endsAt => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!Number.isInteger(endsAt)) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= endsAt * 1000) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [endsAt]);
  return now;
};

// The current user's key in the listing's bid list: from the bid they just placed, or made from
// the member key the server saved in their private data.
const useOwnBidderKey = (currentUser, listingId, keyFromBid) => {
  const memberKey = currentUser?.attributes?.profile?.privateData?.auctionBidderKey;
  const [derivedKey, setDerivedKey] = useState(null);
  useEffect(() => {
    let cancelled = false;
    listingBidderKey(memberKey, listingId)
      .then(key => {
        if (!cancelled) {
          setDerivedKey(key);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDerivedKey(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [memberKey, listingId]);
  return keyFromBid || derivedKey;
};

const AuctionSummary = props => {
  const { auction, now, intl } = props;
  const { phase, startsAt, endsAt, bidCount, highestBid, minimumBid, currency } = auction;
  const hasBids = bidCount > 0;
  const amount = hasBids ? highestBid : minimumBid;
  const formattedAmount = amount != null ? formatMoney(intl, new Money(amount, currency)) : null;

  const priceLabelId = !hasBids
    ? 'AuctionPanel.startingBid'
    : phase === AUCTION_PHASE_ENDED
    ? 'AuctionPanel.winningBid'
    : 'AuctionPanel.currentBid';

  const time =
    phase === AUCTION_PHASE_UPCOMING ? (
      <FormattedMessage
        id="AuctionPanel.startsIn"
        values={{ duration: formatAuctionDuration(intl, startsAt * 1000 - now) }}
      />
    ) : phase === AUCTION_PHASE_LIVE ? (
      <FormattedMessage
        id="AuctionPanel.endsIn"
        values={{ duration: formatAuctionDuration(intl, endsAt * 1000 - now) }}
      />
    ) : (
      <FormattedMessage id="AuctionPanel.ended" />
    );

  const dateLine =
    phase === AUCTION_PHASE_UPCOMING ? (
      <FormattedMessage
        id="AuctionPanel.opensAt"
        values={{ date: intl.formatDate(new Date(startsAt * 1000), DATE_TIME_FORMAT) }}
      />
    ) : (
      <FormattedMessage
        id={phase === AUCTION_PHASE_ENDED ? 'AuctionPanel.endedAt' : 'AuctionPanel.endsAt'}
        values={{ date: intl.formatDate(new Date(endsAt * 1000), DATE_TIME_FORMAT) }}
      />
    );

  return (
    <div className={css.summary}>
      <div className={css.priceRow}>
        <div>
          <div className={css.priceLabel}>
            <FormattedMessage id={priceLabelId} />
          </div>
          <div className={css.priceAmount}>{formattedAmount}</div>
        </div>
        <div className={css.bidCount}>
          <FormattedMessage id="AuctionPanel.bidCount" values={{ count: bidCount }} />
        </div>
      </div>
      <div className={css.timeRow}>
        <span
          className={classNames(css.timeLeft, { [css.timeLeftLive]: phase === AUCTION_PHASE_LIVE })}
        >
          {time}
        </span>
        <span className={css.timeDate}>{dateLine}</span>
      </div>
    </div>
  );
};

const BidList = props => {
  const { bids, ownKey, topBid, currency, intl, headingAs: Heading = 'h3' } = props;
  const [showAll, setShowAll] = useState(false);

  if (bids.length === 0) {
    return null;
  }

  // Each member bids once, so bid number N is "Bidder N". Newest (and highest) first.
  const newestFirst = bids
    .map((bid, index) => ({ bid, number: index + 1 }))
    .reverse()
    .slice(0, showAll ? undefined : BIDS_SHOWN);
  const hiddenCount = bids.length - newestFirst.length;

  return (
    <section className={css.bids}>
      <Heading className={css.bidsHeading}>
        <FormattedMessage id="AuctionPanel.bidsHeading" />
      </Heading>
      <ol className={css.bidList}>
        {newestFirst.map(({ bid, number }) => {
          const isOwn = !!ownKey && bid.bidder === ownKey;
          return (
            <li
              key={`${number}-${bid.at}`}
              className={classNames(css.bid, { [css.ownBid]: isOwn, [css.topBid]: bid === topBid })}
            >
              <span className={css.bidder}>
                {isOwn ? (
                  <FormattedMessage id="AuctionPanel.bidderYou" />
                ) : (
                  <FormattedMessage id="AuctionPanel.bidderNumber" values={{ number }} />
                )}
              </span>
              <span className={css.bidAmount}>
                {formatMoney(intl, new Money(bid.amount, currency))}
              </span>
              <time className={css.bidTime} dateTime={new Date(bid.at * 1000).toISOString()}>
                {intl.formatDate(new Date(bid.at * 1000), BID_TIME_FORMAT)}
              </time>
            </li>
          );
        })}
      </ol>
      {hiddenCount > 0 ? (
        <InlineTextButton className={css.showAll} type="button" onClick={() => setShowAll(true)}>
          <FormattedMessage id="AuctionPanel.showAllBids" values={{ count: bids.length }} />
        </InlineTextButton>
      ) : null}
    </section>
  );
};

const BidForm = props => {
  const { minimumBid, currency, intl, onReview } = props;
  const initialValues = useMemo(() => ({ bid: new Money(minimumBid, currency) }), [
    minimumBid,
    currency,
  ]);
  const formattedMinimum = formatMoney(intl, new Money(minimumBid, currency));
  const formattedMaximum = formatMoney(intl, new Money(MAX_BID_SUBUNITS, currency));
  const bidValidators = validators.composeValidators(
    validators.required(intl.formatMessage({ id: 'AuctionPanel.bidRequired' })),
    validators.moneySubUnitAmountAtLeast(
      intl.formatMessage({ id: 'AuctionPanel.bidTooLow' }, { amount: formattedMinimum }),
      minimumBid
    ),
    value =>
      value?.amount > MAX_BID_SUBUNITS
        ? intl.formatMessage({ id: 'AuctionPanel.bidTooHigh' }, { amount: formattedMaximum })
        : undefined
  );

  return (
    <FinalForm
      initialValues={initialValues}
      onSubmit={values => onReview(values.bid.amount)}
      render={({ handleSubmit, invalid }) => (
        <Form onSubmit={handleSubmit} className={css.bidForm}>
          <FieldCurrencyInput
            id="AuctionPanel.bid"
            name="bid"
            label={intl.formatMessage({ id: 'AuctionPanel.bidLabel' })}
            currencyConfig={appSettings.getCurrencyFormatting(currency)}
            placeholder={formattedMinimum}
            validate={bidValidators}
          />
          <p className={css.hint}>
            <FormattedMessage id="AuctionPanel.bidHint" values={{ amount: formattedMinimum }} />
          </p>
          <PrimaryButton type="submit" disabled={invalid}>
            <FormattedMessage id="AuctionPanel.placeBid" />
          </PrimaryButton>
        </Form>
      )}
    />
  );
};

const ConfirmBid = props => {
  const { amount, currency, intl, inProgress, onConfirm, onCancel } = props;
  return (
    <div className={css.confirm}>
      <p className={css.confirmTitle}>
        <FormattedMessage
          id="AuctionPanel.confirmTitle"
          values={{ amount: formatMoney(intl, new Money(amount, currency)) }}
        />
      </p>
      <p className={css.confirmText}>
        <FormattedMessage id="AuctionPanel.confirmText" />
      </p>
      <PrimaryButton type="button" inProgress={inProgress} onClick={onConfirm}>
        <FormattedMessage id="AuctionPanel.confirmBid" />
      </PrimaryButton>
      <SecondaryButton
        className={css.cancelButton}
        type="button"
        disabled={inProgress}
        onClick={onCancel}
      >
        <FormattedMessage id="AuctionPanel.changeAmount" />
      </SecondaryButton>
    </div>
  );
};

// What the auction means for the current user: their bid, a note, or the bid form.
const AuctionStatus = props => {
  const {
    auction,
    ownBid,
    isOwnBidTop,
    isOwnListing,
    isClosed,
    currentUser,
    intl,
    inProgress,
    bidError,
    justPlaced,
    pendingAmount,
    onLogin,
    onReview,
    onConfirm,
    onCancel,
  } = props;
  const { phase, currency, minimumBid } = auction;
  const money = amount => formatMoney(intl, new Money(amount, currency));

  if (isOwnListing) {
    return (
      <p className={css.note}>
        <FormattedMessage id="AuctionPanel.ownListing" />
      </p>
    );
  }

  let ownStatus = null;
  if (ownBid) {
    const messageId =
      phase === AUCTION_PHASE_ENDED
        ? isOwnBidTop
          ? 'AuctionPanel.youWon'
          : 'AuctionPanel.youLost'
        : isOwnBidTop
        ? 'AuctionPanel.youAreHighest'
        : 'AuctionPanel.youAreOutbid';
    ownStatus = (
      <div className={classNames(css.ownStatus, { [css.ownStatusTop]: isOwnBidTop })}>
        {justPlaced ? (
          <p className={css.success} role="status">
            <FormattedMessage id="AuctionPanel.bidPlaced" values={{ amount: money(justPlaced) }} />
          </p>
        ) : null}
        <p className={css.ownStatusText}>
          <FormattedMessage id={messageId} values={{ amount: money(ownBid.amount) }} />
        </p>
        {phase === AUCTION_PHASE_ENDED && isOwnBidTop ? (
          <NamedLink className={css.inboxLink} name="InboxPage" params={{ tab: 'orders' }}>
            <FormattedMessage id="AuctionPanel.CardVibe.goToWin" />
          </NamedLink>
        ) : null}
      </div>
    );
    // An outbid member can bid again while the auction runs
    const canBidAgain = phase === AUCTION_PHASE_LIVE && !isOwnBidTop && !isClosed;
    if (!canBidAgain) {
      return ownStatus;
    }
  }

  if (phase === AUCTION_PHASE_ENDED) {
    return null;
  }
  if (isClosed) {
    return (
      <p className={css.note}>
        <FormattedMessage id="AuctionPanel.closed" />
      </p>
    );
  }
  if (phase === AUCTION_PHASE_UPCOMING) {
    return (
      <p className={css.note}>
        <FormattedMessage id="AuctionPanel.notStartedYet" />
      </p>
    );
  }
  if (phase !== AUCTION_PHASE_LIVE || minimumBid == null) {
    return null;
  }

  const errorMessageId = ERROR_MESSAGE_IDS[(bidError?.code)] || 'AuctionPanel.errorFailed';
  const errorMessage =
    bidError?.code === 'auction-bid-too-low' && bidError.minimumBid ? (
      <FormattedMessage
        id="AuctionPanel.errorOutbid"
        values={{ amount: money(bidError.minimumBid) }}
      />
    ) : (
      <FormattedMessage id={errorMessageId} />
    );

  return (
    <div className={css.bidArea}>
      {ownStatus}
      {bidError ? (
        <p className={css.error} role="alert">
          {errorMessage}
        </p>
      ) : null}
      {!currentUser ? (
        <PrimaryButton type="button" onClick={onLogin}>
          <FormattedMessage id="AuctionPanel.logInToBid" />
        </PrimaryButton>
      ) : pendingAmount ? (
        <ConfirmBid
          amount={pendingAmount}
          currency={currency}
          intl={intl}
          inProgress={inProgress}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      ) : (
        <BidForm minimumBid={minimumBid} currency={currency} intl={intl} onReview={onReview} />
      )}
    </div>
  );
};

/**
 * Auction on the listing page: the current or starting bid, the time left, the bid list, and the
 * form to bid. Bids can't be withdrawn, so the bid is confirmed before it is sent.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className]
 * @param {Object} props.listing
 * @param {Object} [props.currentUser]
 * @param {boolean} props.isOwnListing
 * @param {boolean} props.isClosed
 * @param {Function} props.onPlaceBid (listingId, amount) => Promise, rejects with { code, minimumBid }
 * @param {boolean} [props.placeBidInProgress]
 * @param {string} [props.ownBidderKey] the current user's key, when they bid during this visit
 * @param {ReactNode} [props.payoutDetailsWarning] shown to the seller
 * @param {'h2'|'h3'} [props.sectionHeadingAs]
 * @returns {JSX.Element}
 */
const AuctionPanel = props => {
  const {
    className,
    listing,
    currentUser,
    isOwnListing,
    isClosed,
    onPlaceBid,
    placeBidInProgress,
    ownBidderKey,
    payoutDetailsWarning,
    sectionHeadingAs,
  } = props;
  const intl = useIntl();
  const history = useHistory();
  const location = useLocation();
  const routeConfiguration = useRouteConfiguration();

  const [pendingAmount, setPendingAmount] = useState(null);
  const [bidError, setBidError] = useState(null);
  const [justPlaced, setJustPlaced] = useState(null);

  const endsAt = listing?.attributes?.publicData?.auctionEndsAt;
  const now = useAuctionClock(endsAt);
  const ownKey = useOwnBidderKey(currentUser, listing?.id?.uuid, ownBidderKey);

  const auction = getAuction(listing, now);
  const { bids, currency } = auction;
  // The highest bid wins; on equal amounts, the earlier one
  const topBid = bids.reduce((top, bid) => (!top || bid.amount > top.amount ? bid : top), null);
  // A member who bid again: their highest bid
  const ownBid = ownKey
    ? bids
        .filter(bid => bid.bidder === ownKey)
        .reduce((top, bid) => (!top || bid.amount > top.amount ? bid : top), null)
    : null;

  const goTo = (name, pathParams = {}, state) =>
    history.push(createResourceLocatorString(name, routeConfiguration, pathParams, {}), state);

  const handleReview = amount => {
    setBidError(null);
    if (!isUserAuthorized(currentUser)) {
      goTo('NoAccessPage', { missingAccessRight: NO_ACCESS_PAGE_USER_PENDING_APPROVAL });
    } else if (!hasPermissionToInitiateTransactions(currentUser)) {
      goTo('NoAccessPage', { missingAccessRight: NO_ACCESS_PAGE_INITIATE_TRANSACTIONS });
    } else {
      setPendingAmount(amount);
    }
  };

  const handleConfirm = () => {
    const amount = pendingAmount;
    onPlaceBid(listing.id, amount)
      .then(() => {
        setPendingAmount(null);
        setJustPlaced(amount);
      })
      .catch(e => {
        setPendingAmount(null);
        setBidError(e || { code: 'auction-failed' });
      });
  };

  const handleLogin = () =>
    goTo('LoginPage', {}, { from: `${location.pathname}${location.search}${location.hash}` });

  return (
    <div className={classNames(css.root, className)}>
      <AuctionSummary auction={auction} now={now} intl={intl} />
      {isOwnListing && payoutDetailsWarning ? (
        <div className={css.note}>{payoutDetailsWarning}</div>
      ) : null}
      <AuctionStatus
        auction={auction}
        ownBid={ownBid}
        isOwnBidTop={!!ownBid && ownBid === topBid}
        isOwnListing={isOwnListing}
        isClosed={isClosed}
        currentUser={currentUser}
        intl={intl}
        inProgress={placeBidInProgress}
        bidError={bidError}
        justPlaced={justPlaced}
        pendingAmount={pendingAmount}
        onLogin={handleLogin}
        onReview={handleReview}
        onConfirm={handleConfirm}
        onCancel={() => setPendingAmount(null)}
      />
      <BidList
        bids={bids}
        ownKey={ownKey}
        topBid={topBid}
        currency={currency}
        intl={intl}
        headingAs={sectionHeadingAs}
      />
    </div>
  );
};

export default AuctionPanel;
