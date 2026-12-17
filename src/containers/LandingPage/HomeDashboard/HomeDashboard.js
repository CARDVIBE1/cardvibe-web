import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { getAuction, isAuctionListing } from '../../../util/auction';
import {
  dealModeOf,
  SALE_LISTING_TYPE,
  DEAL_MODE_KEY,
  DEAL_MODE_TRADE,
  DEAL_MODE_BOTH,
} from '../../../util/deals';
import { formatMoney } from '../../../util/currency';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { createSlug } from '../../../util/urlHelpers';

import { NamedLink, ResponsiveImage } from '../../../components';

import { CARD_IMAGE_VARIANT } from '../LandingPage.duck';

import css from './HomeDashboard.module.css';

const { Money } = sdkTypes;

const CARD_VARIANTS = [CARD_IMAGE_VARIANT, `${CARD_IMAGE_VARIANT}-2x`];
// Cards that members can trade for: sale cards the seller opened to trades
const TRADE_SEARCH = `?pub_listingType=${SALE_LISTING_TYPE}&pub_${DEAL_MODE_KEY}=${DEAL_MODE_TRADE},${DEAL_MODE_BOTH}`;

const Icon = ({ className, children }) => (
  <svg
    className={classNames(css.lineIcon, className)}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {children}
  </svg>
);

const IconChevron = ({ className }) => (
  <Icon className={className}>
    <path d="m9 6 6 6-6 6" />
  </Icon>
);

const IconStar = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path
      fill="currentColor"
      d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"
    />
  </svg>
);

const IconFlame = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path
      fill="currentColor"
      d="M12 22c4 0 7-2.7 7-6.8 0-3.5-2.4-6-4.3-8.2-.4 1.9-1.3 3.2-2.7 3.9C12.3 7.6 10.7 4.7 8 2c.3 3.6-1.5 5.8-3 7.9-1.1 1.5-2 3.2-2 5.3C3 19.3 7 22 12 22Z"
    />
  </svg>
);

// A card shape with a star, shown where a listing has no photo
const CardPlaceholder = ({ className }) => (
  <div className={classNames(css.placeholderCard, className)} aria-hidden="true">
    <IconStar className={css.placeholderStar} />
  </div>
);

const getBadge = listing => {
  if (isAuctionListing(listing)) {
    return { messageId: 'HomeDashboard.badgeAuction', className: css.badgeAuction };
  }
  const mode = dealModeOf(listing);
  return mode === DEAL_MODE_BOTH
    ? { messageId: 'HomeDashboard.badgeBoth', className: css.badgeBoth }
    : mode === DEAL_MODE_TRADE
    ? { messageId: 'HomeDashboard.badgeTrade', className: css.badgeTrade }
    : { messageId: 'HomeDashboard.badgeSale', className: css.badgeSale };
};

// Auctions show the highest bid so far, or the starting bid
const getPrice = (listing, intl) => {
  const { price } = listing.attributes;
  if (!price) {
    return null;
  }
  if (isAuctionListing(listing)) {
    const { highestBid } = getAuction(listing);
    return formatMoney(intl, new Money(highestBid || price.amount, price.currency));
  }
  return formatMoney(intl, price);
};

const RecentCard = ({ listing, intl }) => {
  const { title = '' } = listing.attributes;
  const image = listing.images?.[0];
  const badge = getBadge(listing);
  const price = getPrice(listing, intl);

  return (
    <NamedLink
      className={css.card}
      name="ListingPage"
      params={{ id: listing.id.uuid, slug: createSlug(title) }}
    >
      <div className={css.cardImageWrapper}>
        {image ? (
          <ResponsiveImage
            rootClassName={css.cardImage}
            alt={title}
            image={image}
            variants={CARD_VARIANTS}
            sizes="(max-width: 767px) 40vw, 180px"
          />
        ) : (
          <CardPlaceholder className={css.cardImage} />
        )}
      </div>
      <div className={css.cardMeta}>
        {price ? <span className={css.cardPrice}>{price}</span> : null}
        <span className={classNames(css.badge, badge.className)}>
          <FormattedMessage id={badge.messageId} />
        </span>
      </div>
      <span className={css.cardTitle}>{title}</span>
    </NamedLink>
  );
};

// Three fanned cards on the banner: photos of the newest listings, or card shapes
const CardFan = ({ listings }) => {
  const images = listings
    .map(listing => listing.images?.[0])
    .filter(Boolean)
    .slice(0, 3);
  const positions = [css.fanLeft, css.fanCenter, css.fanRight];

  return (
    <div className={css.fan} aria-hidden="true">
      {positions.map((positionClass, i) => (
        <div key={positionClass} className={classNames(css.fanCard, positionClass)}>
          {images[i] ? (
            <ResponsiveImage
              rootClassName={css.fanImage}
              alt=""
              image={images[i]}
              variants={CARD_VARIANTS}
              sizes="(max-width: 767px) 80px, 160px"
            />
          ) : (
            <CardPlaceholder className={css.fanImage} />
          )}
        </div>
      ))}
    </div>
  );
};

const Tile = ({ name, to, accentClassName, labelId, children }) => (
  <NamedLink name={name} to={to} className={classNames(css.tile, accentClassName)}>
    <Icon className={css.tileIcon}>{children}</Icon>
    <span className={css.tileLabel}>
      <FormattedMessage id={labelId} />
    </span>
  </NamedLink>
);

/**
 * CardVibe's home page dashboard: a welcome banner, shortcuts and the newest cards.
 * It replaces the hero section of the landing page that is built in Console.
 *
 * @component
 * @param {Object} props
 * @param {string} props.sectionId id of the section, from the page builder
 * @param {Object?} props.currentUser signed-in user, if any
 * @param {Array<Object>} props.listings newest listings, with images
 * @param {boolean} props.inProgress whether the listings are loading
 * @param {Object?} props.error error from loading the listings
 * @returns {JSX.Element} home dashboard section
 */
const HomeDashboard = props => {
  const { sectionId, currentUser, listings = [], inProgress = false, error = null } = props;
  const intl = useIntl();
  const firstName = currentUser?.attributes?.profile?.firstName;
  const recentHeadingId = `${sectionId}-recent`;

  return (
    <section id={sectionId} className={css.root}>
      <div className={css.banner}>
        <div className={css.bannerText}>
          <h1 className={css.bannerTitle}>
            {firstName ? (
              <FormattedMessage id="HomeDashboard.welcomeBack" values={{ name: firstName }} />
            ) : (
              <FormattedMessage id="HomeDashboard.welcome" />
            )}
          </h1>
          <p className={css.bannerSubtitle}>
            <FormattedMessage id="HomeDashboard.subtitle" />
          </p>
          <NamedLink name="SearchPage" className={css.searchButton}>
            <Icon className={css.searchButtonIcon}>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </Icon>
            <FormattedMessage id="HomeDashboard.startSearching" />
            <IconChevron className={css.searchButtonChevron} />
          </NamedLink>
        </div>
        <CardFan listings={listings} />
      </div>

      <nav
        className={css.tiles}
        aria-label={intl.formatMessage({ id: 'HomeDashboard.shortcutsLabel' })}
      >
        <Tile name="SearchPage" accentClassName={css.tileTeal} labelId="HomeDashboard.buy">
          <path d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2" />
          <circle cx="9.5" cy="19" r="1.4" />
          <circle cx="17" cy="19" r="1.4" />
        </Tile>
        <Tile name="NewListingPage" accentClassName={css.tilePurple} labelId="HomeDashboard.sell">
          <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" />
          <circle cx="7.5" cy="7.5" r="1.5" />
        </Tile>
        <Tile
          name="SearchPage"
          to={{ search: TRADE_SEARCH }}
          accentClassName={css.tileTeal}
          labelId="HomeDashboard.trade"
        >
          <path d="M7 4 3 8l4 4" />
          <path d="M3 8h14" />
          <path d="m17 20 4-4-4-4" />
          <path d="M21 16H7" />
        </Tile>
        <Tile
          name="ManageListingsPage"
          accentClassName={css.tilePurple}
          labelId="HomeDashboard.myCollection"
        >
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 8h6M9 12h6M9 16h4" />
        </Tile>
      </nav>

      <section className={css.panel} aria-labelledby={recentHeadingId}>
        <div className={css.panelHeader}>
          <h2 id={recentHeadingId} className={css.panelTitle}>
            <IconFlame className={css.flame} />
            <FormattedMessage id="HomeDashboard.recentlyAdded" />
          </h2>
          <NamedLink name="SearchPage" className={css.viewAll}>
            <FormattedMessage id="HomeDashboard.viewAll" />
            <IconChevron className={css.viewAllChevron} />
          </NamedLink>
        </div>
        {listings.length > 0 ? (
          <ul className={css.cardList}>
            {listings.map(listing => (
              <li key={listing.id.uuid} className={css.cardItem}>
                <RecentCard listing={listing} intl={intl} />
              </li>
            ))}
          </ul>
        ) : error ? (
          <p className={css.emptyText}>
            <FormattedMessage id="HomeDashboard.loadError" />
          </p>
        ) : !inProgress ? (
          <p className={css.emptyText}>
            <FormattedMessage id="HomeDashboard.noListings" />{' '}
            <NamedLink name="NewListingPage" className={css.emptyLink}>
              <FormattedMessage id="HomeDashboard.listCard" />
            </NamedLink>
          </p>
        ) : null}
      </section>
    </section>
  );
};

export default HomeDashboard;
