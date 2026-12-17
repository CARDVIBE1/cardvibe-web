// ⚠️ If you modify the styling of this component and you're using the SectionListings component in your marketplace (featured listings)
// please reflect those changes in the calculateCarouselHeight function in SectionListing.js to avoid layout issues
import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';

import { useIntl } from '../../util/reactIntl';
import { requireListingImage } from '../../util/configHelpers';
import { lazyLoadWithDimensions } from '../../util/uiHelpers';
import { createSlug } from '../../util/urlHelpers';
import {
  AUCTION_PHASE_ENDED,
  AUCTION_PHASE_LIVE,
  AUCTION_PHASE_UPCOMING,
  formatAuctionDuration,
  getAuction,
} from '../../util/auction';

import {
  AspectRatioWrapper,
  NamedLink,
  ResponsiveImage,
  ListingCardThumbnail,
} from '../../components';

import { getListingCardTranslations } from './ListingCard.helpers';
import { dealModeOf, DEAL_MODE_TRADE, DEAL_MODE_BOTH, DEAL_MODE_KEEP } from '../../util/deals';

import css from './ListingCard.module.css';

const LazyImage = lazyLoadWithDimensions(ResponsiveImage, { nearViewportMargin: 600 });

// "2d 3h left", "Starts in 5h 10m" or "Ended". Rendered only in the browser, since it depends on
// the visitor's clock (the server's render would not match).
// Cards show whole minutes, so a refresh every 30 seconds keeps them current
const CARD_CLOCK_MS = 30 * 1000;

const AuctionTimeMaybe = props => {
  const { listing, intl, className = css.auctionTime } = props;
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), CARD_CLOCK_MS);
    return () => clearInterval(interval);
  }, []);
  if (!now) {
    return null;
  }
  const { phase, startsAt, endsAt } = getAuction(listing, now);
  const text =
    phase === AUCTION_PHASE_LIVE
      ? intl.formatMessage(
          { id: 'ListingCard.auctionTimeLeft' },
          { duration: formatAuctionDuration(intl, endsAt * 1000 - now, { showSeconds: false }) }
        )
      : phase === AUCTION_PHASE_UPCOMING
      ? intl.formatMessage(
          { id: 'ListingCard.auctionStartsIn' },
          { duration: formatAuctionDuration(intl, startsAt * 1000 - now, { showSeconds: false }) }
        )
      : phase === AUCTION_PHASE_ENDED
      ? intl.formatMessage({ id: 'ListingCard.auctionEnded' })
      : null;
  return text ? <span className={className}>{text}</span> : null;
};

// How the card is offered: an auction, or a standard listing for sale, for trade or both
const getOfferBadge = (listing, isAuction) => {
  if (isAuction) {
    return { messageId: 'ListingCard.badgeAuction', className: css.badgeAuction };
  }
  // Sale cards: for sale, for trade, or "Sale or Trade"
  const mode = dealModeOf(listing);
  return mode === DEAL_MODE_BOTH
    ? { messageId: 'ListingCard.badgeBoth', className: css.badgeBoth }
    : mode === DEAL_MODE_TRADE
    ? { messageId: 'ListingCard.badgeTrade', className: css.badgeTrade }
    : mode === DEAL_MODE_KEEP
    ? { messageId: 'ListingCard.badgeKeep', className: css.badgeKeep }
    : mode
    ? { messageId: 'ListingCard.badgeSale', className: css.badgeSale }
    : null;
};

// The label of the seller's state, e.g. "NSW", from the listing field set up in Console
const getStateLabel = (listing, config) => {
  const state = listing?.attributes?.publicData?.state;
  if (!state) {
    return null;
  }
  const stateField = config.listing?.listingFields?.find(field => field.key === 'state');
  const option = stateField?.enumOptions?.find(o => `${o.option}` === `${state}`);
  return option?.label || null;
};

const IconPin = () => (
  <svg className={css.pinIcon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.3" />
  </svg>
);

/**
 * The card details from CardVibe's search design: title, player, price with how the card is
 * offered, and the seller's state.
 */
const CardDetails = props => {
  const { listing, config, intl, translations } = props;
  const { titleFormatted, showPrice, priceTooltip, priceMessage, isAuction } = translations;
  const player = listing?.attributes?.publicData?.player;
  const badge = getOfferBadge(listing, isAuction);
  const stateLabel = getStateLabel(listing, config);

  return (
    <div className={css.details}>
      <div className={css.detailsTitle}>{titleFormatted}</div>
      {player ? <div className={css.detailsPlayer}>{player}</div> : null}
      <div className={css.detailsPriceRow}>
        {showPrice ? (
          <div className={css.detailsPrice} title={priceTooltip}>
            {priceMessage}
          </div>
        ) : null}
        {badge ? (
          <span className={classNames(css.badge, badge.className)}>
            {intl.formatMessage({ id: badge.messageId })}
          </span>
        ) : null}
      </div>
      {isAuction ? (
        <AuctionTimeMaybe listing={listing} intl={intl} className={css.detailsAuctionTime} />
      ) : null}
      {stateLabel ? (
        <div className={css.detailsLocation}>
          <IconPin />
          {stateLabel}
        </div>
      ) : null}
    </div>
  );
};

/**
 * ListingCardImage
 * Component responsible for rendering the image part of the listing card.
 * It either renders the first image from the listing's images array with lazy loading,
 * or a stylized placeholder if images are disabled for the listing type.
 * Also wraps the image in a fixed aspect ratio container for consistent layout.
 * @component
 * @param {Object} props
 * @param {Object} props.listing listing entity with image data
 * @param {Function?} props.setActivePropsMaybe mouse enter/leave handlers for map highlighting
 * @param {string} props.title listing title for alt text
 * @param {string} props.renderSizes img/srcset size rules
 * @param {number} props.aspectWidth aspect ratio width
 * @param {number} props.aspectHeight aspect ratio height
 * @param {string} props.variantPrefix image variant prefix (e.g. "listing-card")
 * @param {boolean} props.showListingImage whether to show actual listing image or not
 * @param {Object?} props.style the background color for the listing card with no image
 * @returns {JSX.Element} listing image with fixed aspect ratio or fallback preview
 */
const ListingCardImage = props => {
  const {
    listing,
    setActivePropsMaybe,
    title,
    renderSizes,
    aspectWidth,
    aspectHeight,
    variantPrefix,
    aspectRatioClassName,
    lazyLoadImage,
  } = props;

  const firstImage = listing?.images?.[0] || null;
  const variants = firstImage
    ? Object.keys(firstImage?.attributes?.variants).filter(k => k.startsWith(variantPrefix))
    : [];

  const aspectRatioClass = aspectRatioClassName || css.aspectRatioWrapper;
  const ImageComponent = lazyLoadImage ? LazyImage : ResponsiveImage;

  return (
    <AspectRatioWrapper
      className={aspectRatioClass}
      width={aspectWidth}
      height={aspectHeight}
      {...setActivePropsMaybe}
    >
      <ImageComponent
        rootClassName={css.rootForImage}
        alt={title}
        image={firstImage}
        variants={variants}
        sizes={renderSizes}
      />
    </AspectRatioWrapper>
  );
};

// The template's price, title and author block, under the image
const ListingCardInfo = props => {
  const { listing, intl, translations, showListingImage, showAuthorInfo, darkMode } = props;
  const {
    titleFormatted,
    showPrice,
    priceTooltip,
    priceMessage,
    authorName,
    isAuction,
  } = translations;
  return (
    <div className={css.info}>
      {showPrice ? (
        <div
          className={classNames(css.price, { [css.auctionPrice]: isAuction })}
          title={priceTooltip}
        >
          {priceMessage}
          {isAuction ? <AuctionTimeMaybe listing={listing} intl={intl} /> : null}
        </div>
      ) : null}
      <div className={css.mainInfo}>
        {showListingImage && (
          <div className={classNames(css.title, { [css.lightText]: darkMode })}>
            {titleFormatted}
          </div>
        )}
        {showAuthorInfo ? (
          <div className={classNames(css.authorInfo, { [css.lightText]: darkMode })}>
            {authorName}
          </div>
        ) : null}
      </div>
    </div>
  );
};

/**
 * ListingCard
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to component's own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string?} props.aspectRatioClassName custom className for AspectRatioWrapper component
 * @param {Object} props.listing API entity: listing or ownListing
 * @param {string?} props.renderSizes for img/srcset
 * @param {Function?} props.setActiveListing
 * @param {boolean?} props.showAuthorInfo
 * @param {boolean?} props.showCardDetails show the player, how the card is offered and the
 *   seller's state, as on the search page
 * @returns {JSX.Element} listing card to be used in search result panel etc.
 */
export const ListingCard = props => {
  const config = useConfiguration();
  const intl = props.intl || useIntl();

  const {
    className,
    rootClassName,
    aspectRatioClassName,
    darkMode,
    listing,
    renderSizes,
    setActiveListing,
    showAuthorInfo = true,
    showCardDetails = false,
    lazyLoadImage = true,
  } = props;

  const translations = getListingCardTranslations(listing, config, intl);
  const { titlePlain, cardAriaLabel } = translations;

  const classes = classNames(rootClassName || css.root, className, {
    [css.detailsRoot]: showCardDetails,
  });

  const id = listing?.id?.uuid;
  const { title = '', publicData } = listing?.attributes || {};
  const slug = createSlug(title);

  const { listingType, cardStyle } = publicData || {};
  const validListingTypes = config.listing.listingTypes || [];
  const foundListingTypeConfig = validListingTypes.find(conf => conf.listingType === listingType);
  // Render the listing image only if listing images are enabled in the listing type
  const showListingImage = requireListingImage(foundListingTypeConfig);

  const {
    aspectWidth = 1,
    aspectHeight = 1,
    variantPrefix = 'listing-card',
  } = config.layout.listingImage;

  // Sets the listing as active in the search map when hovered (if the search map is enabled)
  const setActivePropsMaybe = setActiveListing
    ? {
        onMouseEnter: () => setActiveListing(listing?.id),
        onMouseLeave: () => setActiveListing(null),
      }
    : null;

  return (
    <NamedLink
      className={classes}
      name="ListingPage"
      params={{ id, slug }}
      ariaLabel={cardAriaLabel}
    >
      {showListingImage ? (
        <ListingCardImage
          renderSizes={renderSizes}
          title={titlePlain}
          listing={listing}
          setActivePropsMaybe={setActivePropsMaybe}
          aspectWidth={aspectWidth}
          aspectHeight={aspectHeight}
          variantPrefix={variantPrefix}
          aspectRatioClassName={aspectRatioClassName}
          lazyLoadImage={lazyLoadImage}
        />
      ) : (
        <ListingCardThumbnail
          style={cardStyle}
          listingTitle={title}
          className={aspectRatioClassName}
          width={aspectWidth}
          height={aspectHeight}
          setActivePropsMaybe={setActivePropsMaybe}
        />
      )}
      {showCardDetails ? (
        <CardDetails listing={listing} config={config} intl={intl} translations={translations} />
      ) : (
        <ListingCardInfo
          listing={listing}
          intl={intl}
          translations={translations}
          showListingImage={showListingImage}
          showAuthorInfo={showAuthorInfo}
          darkMode={darkMode}
        />
      )}
    </NamedLink>
  );
};

export default ListingCard;
