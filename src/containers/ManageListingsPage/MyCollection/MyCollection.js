import React, { useEffect, useMemo, useRef, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { formatMoney } from '../../../util/currency';
import { types as sdkTypes } from '../../../util/sdkLoader';
import {
  LISTING_PAGE_PARAM_TYPE_DRAFT,
  LISTING_PAGE_PARAM_TYPE_EDIT,
  createSlug,
} from '../../../util/urlHelpers';
import {
  CARD_DEAL_MODES,
  DEAL_MODE_KEEP,
  dealModeOf,
  isSharedKeepCard,
  shouldBePublished,
} from '../../../util/deals';
import {
  AspectRatioWrapper,
  Button,
  NamedLink,
  ResponsiveImage,
  SecondaryButton,
} from '../../../components';

import {
  TABS,
  TAB_ALL,
  collectionCards,
  countByTab,
  filterCards,
  isAuctionCard,
  sportsOf,
  stockOf,
} from './collectionHelpers';
import css from './MyCollection.module.css';

const { Money } = sdkTypes;

const imageVariantsOf = (image, variantPrefix) =>
  image
    ? Object.keys(image.attributes?.variants || {}).filter(k => k.startsWith(variantPrefix))
    : [];

const CardImage = props => {
  const { listing, layout, sizes, className } = props;
  const { aspectWidth = 1, aspectHeight = 1, variantPrefix = 'listing-card' } = layout || {};
  const image = listing.images?.[0] || null;
  return (
    <AspectRatioWrapper className={className} width={aspectWidth} height={aspectHeight}>
      <ResponsiveImage
        rootClassName={css.image}
        alt={listing.attributes.title}
        image={image}
        variants={imageVariantsOf(image, variantPrefix)}
        sizes={sizes}
      />
    </AspectRatioWrapper>
  );
};

// The card's status as shown on its tile and in the panel
const statusOf = listing => {
  const { state } = listing.attributes;
  if (state === 'draft') {
    return 'draft';
  }
  if (isAuctionCard(listing)) {
    return state === 'closed' ? 'auctionEnded' : 'auction';
  }
  const mode = dealModeOf(listing);
  if (mode !== DEAL_MODE_KEEP && stockOf(listing) === 0) {
    return 'done';
  }
  if (state === 'closed' && shouldBePublished(listing)) {
    return 'notListed';
  }
  return mode;
};

const CardTile = props => {
  const { listing, isSelected, onSelect, layout } = props;
  const quantity = stockOf(listing);
  const status = statusOf(listing);
  return (
    <button
      type="button"
      className={classNames(css.tile, { [css.tileSelected]: isSelected })}
      onClick={() => onSelect(listing.id.uuid)}
      aria-pressed={isSelected}
    >
      <CardImage
        listing={listing}
        layout={layout}
        className={css.tileImage}
        sizes="(max-width: 767px) 50vw, 200px"
      />
      <span className={css.tileFooter}>
        <span className={css.tileTitle}>{listing.attributes.title}</span>
        {quantity != null && quantity > 0 ? (
          <span className={css.tileQuantity}>
            <FormattedMessage id="MyCollection.quantityShort" values={{ quantity }} />
          </span>
        ) : null}
      </span>
      <span className={classNames(css.status, css[`status_${status}`])}>
        <FormattedMessage id={`MyCollection.status.${status}`} />
      </span>
    </button>
  );
};

const editLinkParams = (listing, tab = 'details') => {
  const isDraft = listing.attributes.state === 'draft';
  return {
    id: listing.id.uuid,
    slug: createSlug(listing.attributes.title || 'card'),
    type: isDraft ? LISTING_PAGE_PARAM_TYPE_DRAFT : LISTING_PAGE_PARAM_TYPE_EDIT,
    tab,
  };
};

/**
 * The selected card: its details, value and status switch, with Edit and Remove.
 */
const CardPanel = props => {
  const { listing, layout, updateInProgress, updateError, onUpdateCard, onClose } = props;
  const intl = useIntl();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [needsPrice, setNeedsPrice] = useState(false);
  const panelRef = useRef(null);

  // Bring the panel into view when a card is picked (on phones it sits above the cards)
  useEffect(() => {
    panelRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, []);

  const { title, description, price, state, publicData = {} } = listing.attributes;
  const quantity = stockOf(listing);
  const mode = dealModeOf(listing);
  const status = statusOf(listing);
  const isAuction = isAuctionCard(listing);
  const isDraft = state === 'draft';
  const isShared = isSharedKeepCard(listing);
  const listingId = listing.id;
  const slug = createSlug(title || 'card');

  const totalValue =
    price && quantity > 0 ? new Money(price.amount * quantity, price.currency) : null;

  const changeMode = newMode => {
    setNeedsPrice(false);
    if (newMode === mode) {
      return;
    }
    // Cards on the market need a price; a Keep card may not have one yet
    if (newMode !== DEAL_MODE_KEEP && !price) {
      setNeedsPrice(true);
      return;
    }
    onUpdateCard({ listingId, dealMode: newMode });
  };

  return (
    <section ref={panelRef} className={css.panel} aria-label={title}>
      <button type="button" className={css.panelClose} onClick={onClose}>
        <FormattedMessage id="MyCollection.closePanel" />
      </button>
      <div className={css.panelTop}>
        <CardImage
          listing={listing}
          layout={layout}
          className={css.panelImage}
          sizes="(max-width: 767px) 40vw, 160px"
        />
        <div className={css.panelSummary}>
          <h2 className={css.panelTitle}>{title}</h2>
          {publicData.player ? <p className={css.panelPlayer}>{publicData.player}</p> : null}
          <span className={classNames(css.status, css.panelStatus, css[`status_${status}`])}>
            <FormattedMessage id={`MyCollection.status.${status}`} />
          </span>
          {quantity != null ? (
            <p className={css.panelLine}>
              <span className={css.panelLabel}>
                <FormattedMessage id="MyCollection.quantityLabel" />
              </span>
              <FormattedMessage id="MyCollection.quantityValue" values={{ quantity }} />
            </p>
          ) : null}
          {price ? (
            <p className={css.panelLine}>
              <span className={css.panelLabel}>
                <FormattedMessage
                  id={isAuction ? 'MyCollection.startingPriceLabel' : 'MyCollection.priceLabel'}
                />
              </span>
              <span className={css.panelPrice}>{formatMoney(intl, price)}</span>
            </p>
          ) : null}
        </div>
      </div>

      {totalValue && !isAuction ? (
        <p className={css.totalValue}>
          <span>
            <FormattedMessage id="MyCollection.totalValueLabel" />
          </span>
          <span className={css.totalValueAmount}>{formatMoney(intl, totalValue)}</span>
        </p>
      ) : null}

      {description ? <p className={css.description}>{description}</p> : null}

      {isAuction ? (
        <p className={css.note}>
          <FormattedMessage id="MyCollection.auctionNote" />
        </p>
      ) : (
        <fieldset className={css.statusSwitch} disabled={updateInProgress}>
          <legend className={css.panelLabel}>
            <FormattedMessage id="MyCollection.statusLabel" />
          </legend>
          <div className={css.statusOptions}>
            {CARD_DEAL_MODES.map(option => (
              <button
                key={option}
                type="button"
                className={classNames(css.statusOption, {
                  [css.statusOptionSelected]: option === mode,
                })}
                aria-pressed={option === mode}
                onClick={() => changeMode(option)}
              >
                <FormattedMessage id={`MyCollection.statusOption.${option}`} />
              </button>
            ))}
          </div>
          {mode === DEAL_MODE_KEEP ? (
            <label className={css.shareToggle}>
              <input
                type="checkbox"
                checked={isShared}
                onChange={e => {
                  setNeedsPrice(false);
                  onUpdateCard({ listingId, shared: e.target.checked });
                }}
              />
              <span>
                <FormattedMessage id="MyCollection.shareOnProfile" />
              </span>
            </label>
          ) : null}
          {needsPrice ? (
            <p className={css.note}>
              <FormattedMessage
                id="MyCollection.needsPrice"
                values={{
                  link: text => (
                    <NamedLink
                      name="EditListingPage"
                      params={editLinkParams(listing, 'pricing-and-stock')}
                    >
                      {text}
                    </NamedLink>
                  ),
                }}
              />
            </p>
          ) : null}
          {isDraft ? (
            <p className={css.note}>
              <FormattedMessage id="MyCollection.draftNote" />
            </p>
          ) : status === 'notListed' ? (
            <p className={css.note}>
              <FormattedMessage id="MyCollection.notListedNote" />
            </p>
          ) : mode === DEAL_MODE_KEEP ? (
            <p className={css.note}>
              <FormattedMessage
                id={isShared ? 'MyCollection.keepSharedNote' : 'MyCollection.keepPrivateNote'}
              />
            </p>
          ) : null}
          {updateError ? (
            <p className={css.error}>
              <FormattedMessage id="MyCollection.updateFailed" />
            </p>
          ) : null}
        </fieldset>
      )}

      {status === 'notListed' ? (
        <Button
          type="button"
          className={css.panelButton}
          inProgress={updateInProgress}
          onClick={() => onUpdateCard({ listingId, dealMode: mode })}
        >
          <FormattedMessage id="MyCollection.listAgain" />
        </Button>
      ) : null}

      <div className={css.panelActions}>
        {state === 'published' ? (
          <NamedLink
            className={css.panelLink}
            name="ListingPage"
            params={{ id: listingId.uuid, slug }}
          >
            <FormattedMessage id="MyCollection.viewListing" />
          </NamedLink>
        ) : null}
        <NamedLink
          className={css.panelLink}
          name="EditListingPage"
          params={editLinkParams(listing)}
        >
          <FormattedMessage id={isDraft ? 'MyCollection.finishCard' : 'MyCollection.edit'} />
        </NamedLink>
        {confirmRemove ? null : (
          <button
            type="button"
            className={css.removeButton}
            onClick={() => setConfirmRemove(true)}
            disabled={updateInProgress}
          >
            <FormattedMessage id="MyCollection.remove" />
          </button>
        )}
      </div>
      {confirmRemove ? (
        <div className={css.confirmRemove} role="group">
          <p>
            <FormattedMessage id="MyCollection.removeConfirm" />
          </p>
          <div className={css.confirmButtons}>
            <SecondaryButton type="button" onClick={() => setConfirmRemove(false)}>
              <FormattedMessage id="MyCollection.removeCancel" />
            </SecondaryButton>
            <Button
              type="button"
              inProgress={updateInProgress}
              onClick={() =>
                onUpdateCard({ listingId, removed: true }).then(result => {
                  if (result) {
                    setConfirmRemove(false);
                    onClose();
                  }
                })
              }
            >
              <FormattedMessage id="MyCollection.removeYes" />
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
};

/**
 * My Card Collection: every card the member owns, by status, with a search, a sport filter and the
 * selected card's panel.
 *
 * @param {Object} props
 * @param {Array<Object>} props.listings own listings
 * @param {boolean} props.listingsAreLoaded
 * @param {Array<Object>} props.categories the marketplace's category tree
 * @param {Object} props.layout config.layout.listingImage
 * @param {Object|null} props.updatingCard listing id being updated
 * @param {Object|null} props.updateCardError
 * @param {Function} props.onUpdateCard ({ listingId, dealMode?, shared?, removed? }) => Promise
 */
const MyCollection = props => {
  const {
    listings,
    listingsAreLoaded,
    categories,
    layout,
    updatingCard,
    updateCardError,
    onUpdateCard,
  } = props;
  const intl = useIntl();
  const [tab, setTab] = useState(TAB_ALL);
  const [sport, setSport] = useState('');
  const [keywords, setKeywords] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const cards = useMemo(() => collectionCards(listings), [listings]);
  const counts = useMemo(() => countByTab(cards), [cards]);
  const sports = useMemo(() => sportsOf(cards, categories), [cards, categories]);
  const shownCards = useMemo(() => filterCards(cards, { tab, sport: sport || null, keywords }), [
    cards,
    tab,
    sport,
    keywords,
  ]);
  const selected = cards.find(c => c.id.uuid === selectedId) || null;
  const updateCard = arg => onUpdateCard(arg).catch(() => null);

  return (
    <div className={css.root}>
      <div className={css.header}>
        <h1 className={css.heading}>
          <FormattedMessage id="MyCollection.heading" />
        </h1>
        <NamedLink className={css.addCard} name="NewListingPage">
          <FormattedMessage id="MyCollection.addCard" />
        </NamedLink>
      </div>

      <div
        className={css.tabs}
        role="tablist"
        aria-label={intl.formatMessage({ id: 'MyCollection.tabsLabel' })}
      >
        {TABS.map(t => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={t === tab}
            className={classNames(css.tab, { [css.tabSelected]: t === tab })}
            onClick={() => setTab(t)}
          >
            <FormattedMessage id={`MyCollection.tab.${t}`} />
            <span className={css.tabCount}>{counts[t]}</span>
          </button>
        ))}
      </div>

      <div className={css.toolbar}>
        <input
          type="search"
          className={css.search}
          value={keywords}
          onChange={e => setKeywords(e.target.value)}
          placeholder={intl.formatMessage({ id: 'MyCollection.searchPlaceholder' })}
          aria-label={intl.formatMessage({ id: 'MyCollection.searchPlaceholder' })}
        />
        {sports.length > 1 ? (
          <select
            className={css.sportSelect}
            value={sport}
            onChange={e => setSport(e.target.value)}
            aria-label={intl.formatMessage({ id: 'MyCollection.sportLabel' })}
          >
            <option value="">{intl.formatMessage({ id: 'MyCollection.allSports' })}</option>
            {sports.map(s => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {listingsAreLoaded && cards.length === 0 ? (
        <div className={css.empty}>
          <p>
            <FormattedMessage id="MyCollection.empty" />
          </p>
          <NamedLink className={css.addCard} name="NewListingPage">
            <FormattedMessage id="MyCollection.addFirstCard" />
          </NamedLink>
        </div>
      ) : (
        <div className={classNames(css.content, { [css.contentWithPanel]: !!selected })}>
          <div>
            {listingsAreLoaded && shownCards.length === 0 ? (
              <p className={css.noMatches}>
                <FormattedMessage id="MyCollection.noMatches" />
              </p>
            ) : null}
            <ul className={css.grid}>
              {shownCards.map(card => (
                <li key={card.id.uuid}>
                  <CardTile
                    listing={card}
                    layout={layout}
                    isSelected={card.id.uuid === selectedId}
                    onSelect={setSelectedId}
                  />
                </li>
              ))}
            </ul>
          </div>
          {selected ? (
            <CardPanel
              key={selected.id.uuid}
              listing={selected}
              layout={layout}
              updateInProgress={updatingCard?.uuid === selected.id.uuid}
              updateError={updateCardError?.listingId?.uuid === selected.id.uuid}
              onUpdateCard={updateCard}
              onClose={() => setSelectedId(null)}
            />
          ) : null}
        </div>
      )}
    </div>
  );
};

export default MyCollection;
