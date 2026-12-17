import React, { useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { AUCTION_LISTING_TYPE } from '../../../config/listing/codeListingTypes';
import {
  SALE_LISTING_TYPE,
  DEAL_MODE_KEY,
  DEAL_MODE_SALE,
  DEAL_MODE_TRADE,
  DEAL_MODE_BOTH,
} from '../../../util/deals';

import css from './CardSearchFilters.module.css';

// How a sale card can be exchanged (search schema set with flex-cli). Values separated by commas
// match any of them.
const DEAL_MODE_PARAM = `pub_${DEAL_MODE_KEY}`;

// Categories with an icon button, in the order of CardVibe's design
const FEATURED_CATEGORY_IDS = ['nba', 'afl', 'nrl', 'nfl', 'pokemon', 'f1-motorsport'];

const CLEAR_CATEGORY = {
  pub_categoryLevel1: null,
  pub_categoryLevel2: null,
  pub_categoryLevel3: null,
};

// All listings, or cards for sale, for trade or at auction. "Sale or Trade" counts as both
const LISTING_KINDS = [
  {
    key: 'all',
    messageId: 'CardSearchFilters.all',
    params: { pub_listingType: null, [DEAL_MODE_PARAM]: null },
  },
  {
    key: 'sale',
    messageId: 'CardSearchFilters.forSale',
    params: {
      pub_listingType: SALE_LISTING_TYPE,
      [DEAL_MODE_PARAM]: `${DEAL_MODE_SALE},${DEAL_MODE_BOTH}`,
    },
  },
  {
    key: 'trade',
    messageId: 'CardSearchFilters.forTrade',
    params: {
      pub_listingType: SALE_LISTING_TYPE,
      [DEAL_MODE_PARAM]: `${DEAL_MODE_TRADE},${DEAL_MODE_BOTH}`,
    },
  },
  {
    key: 'auctions',
    messageId: 'CardSearchFilters.auctions',
    params: { pub_listingType: AUCTION_LISTING_TYPE, [DEAL_MODE_PARAM]: null },
  },
];
const ALL_LISTINGS = LISTING_KINDS[0].params;

const isListingKindActive = (kind, urlQueryParams) =>
  kind.params.pub_listingType === (urlQueryParams.pub_listingType || null) &&
  kind.params[DEAL_MODE_PARAM] === (urlQueryParams[DEAL_MODE_PARAM] || null);

/**
 * The sidebar's listing type buttons stand in for the template's listing type filter, so the
 * sidebar leaves it out. The Filters modal on phones keeps it.
 *
 * @param {Object} filterConfig a filter of the search page
 * @returns {boolean} true when the sidebar shows CardVibe's buttons instead
 */
export const isReplacedInSidebar = filterConfig => filterConfig.schemaType === 'listingType';

const findSubcategory = (categories, id) => {
  for (const parent of categories) {
    const category = (parent.subcategories || []).find(c => c.id === id);
    if (category) {
      return { parentId: parent.id, category };
    }
  }
  return null;
};

const getFeaturedCategories = listingCategories =>
  FEATURED_CATEGORY_IDS.map(id => findSubcategory(listingCategories, id)).filter(Boolean);

// Selecting the selected category again clears it
const getCategoryParams = (urlQueryParams, level1, level2 = null) => {
  const isSelected =
    level1 === (urlQueryParams.pub_categoryLevel1 || null) &&
    level2 === (urlQueryParams.pub_categoryLevel2 || null);
  return isSelected
    ? CLEAR_CATEGORY
    : { ...CLEAR_CATEGORY, pub_categoryLevel1: level1, pub_categoryLevel2: level2 };
};

const Svg = ({ className, children }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {children}
  </svg>
);

const OVAL_BALL = (
  <>
    <ellipse cx="12" cy="12" rx="9.5" ry="5.5" transform="rotate(-40 12 12)" />
    <path d="M8.5 15 15.5 9M9.9 12.6l1.2 1.4M11.4 11.3l1.2 1.4M12.9 10l1.2 1.4" />
  </>
);

const CATEGORY_ICONS = {
  nba: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3v18M5.6 5.6a9 9 0 0 1 0 12.8M18.4 5.6a9 9 0 0 0 0 12.8" />
    </>
  ),
  afl: OVAL_BALL,
  nrl: OVAL_BALL,
  nfl: OVAL_BALL,
  pokemon: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="m12 8.5 1.1 2.2 2.4.4-1.7 1.7.4 2.4-2.2-1.2-2.2 1.2.4-2.4-1.7-1.7 2.4-.4Z" />
    </>
  ),
  'f1-motorsport': (
    <>
      <path d="M5 21V4" />
      <path d="M5 4h11.5l-2.2 4 2.2 4H5" />
    </>
  ),
};

const CategoryButton = props => {
  const { isSelected, icon, label, onClick, ...rest } = props;
  return (
    <button
      type="button"
      className={classNames(css.categoryButton, { [css.categoryButtonActive]: isSelected })}
      onClick={onClick}
      {...rest}
    >
      <Svg className={css.categoryIcon}>{icon}</Svg>
      <span className={css.categoryName}>{label}</span>
    </button>
  );
};

const ListingKindButtons = props => {
  const { className, urlQueryParams, onUpdateFilters } = props;
  const intl = useIntl();
  return (
    <div
      className={className}
      role="group"
      aria-label={intl.formatMessage({ id: 'FilterComponent.listingTypeLabel' })}
    >
      {LISTING_KINDS.map(kind => {
        const isActive = isListingKindActive(kind, urlQueryParams);
        return (
          <button
            key={kind.key}
            type="button"
            className={classNames(css.kindButton, { [css.kindButtonActive]: isActive })}
            aria-pressed={isActive}
            onClick={() => onUpdateFilters(kind.params)}
          >
            <FormattedMessage id={kind.messageId} />
          </button>
        );
      })}
    </div>
  );
};

/**
 * CardVibe's listing type buttons at the top of the search page sidebar: all listings, or cards
 * for sale, for trade or at auction. The template's category filter and other filters follow them.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {Object} props.urlQueryParams the search page's current query params
 * @param {Function} props.onUpdateFilters called with query params to set (null removes one)
 * @param {boolean} [props.showListingTypes] false when the page's path fixes the listing type
 * @returns {JSX.Element|null} listing type buttons with a label like the sidebar's other filters
 */
export const CardSidebarFilters = props => {
  const { className, urlQueryParams = {}, onUpdateFilters, showListingTypes = true } = props;
  if (!showListingTypes) {
    return null;
  }
  const isKindSelected = !!(urlQueryParams.pub_listingType || urlQueryParams[DEAL_MODE_PARAM]);

  return (
    <div className={classNames(css.section, className)}>
      <span className={isKindSelected ? css.sectionLabelSelected : css.sectionLabel}>
        <FormattedMessage id="FilterComponent.listingTypeLabel" />
      </span>
      <ListingKindButtons
        className={css.sidebarKinds}
        urlQueryParams={urlQueryParams}
        onUpdateFilters={onUpdateFilters}
      />
      {isKindSelected ? (
        <button
          type="button"
          className={css.clearButton}
          onClick={() => onUpdateFilters(ALL_LISTINGS)}
        >
          <FormattedMessage id="FilterPlain.clear" />
        </button>
      ) : null}
    </div>
  );
};

/**
 * The top of the search page on phones, where the sidebar is behind the Filters button: a keyword
 * search, category buttons and the listing type buttons, as in CardVibe's design. Hidden from
 * tablet width up, where the top bar has the search and the sidebar has the filters.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {Object} props.urlQueryParams the search page's current query params
 * @param {Array<Object>} props.listingCategories category tree from the marketplace configuration
 * @param {Function} props.onUpdateFilters called with query params to set (null removes one)
 * @param {Function} props.onSubmitKeywords called with the keywords to search for
 * @param {boolean} [props.showListingTypes] false when the page's path fixes the listing type
 * @returns {JSX.Element} search bar for phones
 */
export const CardSearchBar = props => {
  const {
    className,
    urlQueryParams = {},
    listingCategories = [],
    onUpdateFilters,
    onSubmitKeywords,
    showListingTypes = true,
  } = props;
  const intl = useIntl();
  const [showAllCategories, setShowAllCategories] = useState(false);

  const selectedLevel1 = urlQueryParams.pub_categoryLevel1 || null;
  const selectedLevel2 = urlQueryParams.pub_categoryLevel2 || null;
  const featured = getFeaturedCategories(listingCategories);
  const isFeaturedSelected = featured.some(({ category }) => category.id === selectedLevel2);
  const selectCategory = (level1, level2) =>
    onUpdateFilters(getCategoryParams(urlQueryParams, level1, level2));

  const handleSubmit = e => {
    e.preventDefault();
    onSubmitKeywords(e.currentTarget.elements.keywords.value);
  };

  return (
    <div className={classNames(css.bar, className)}>
      <form
        key={urlQueryParams.keywords || ''}
        className={css.searchForm}
        role="search"
        onSubmit={handleSubmit}
      >
        <label htmlFor="CardSearchBar.keywords" className={css.visuallyHidden}>
          <FormattedMessage id="CardSearchFilters.searchLabel" />
        </label>
        <button
          type="submit"
          className={css.searchSubmit}
          aria-label={intl.formatMessage({ id: 'TopbarDesktop.screenreader.search' })}
        >
          <Svg className={css.searchIcon}>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </Svg>
        </button>
        <input
          id="CardSearchBar.keywords"
          name="keywords"
          type="search"
          className={css.searchInput}
          defaultValue={urlQueryParams.keywords || ''}
          placeholder={intl.formatMessage({ id: 'TopbarSearchForm.keywordsPlaceholder' })}
          autoComplete="off"
        />
      </form>

      {featured.length > 0 ? (
        <ul
          className={css.categoryRow}
          aria-label={intl.formatMessage({ id: 'CardSearchFilters.categoriesLabel' })}
        >
          {featured.map(({ parentId, category }) => (
            <li key={category.id} className={css.categoryItem}>
              <CategoryButton
                isSelected={category.id === selectedLevel2}
                aria-pressed={category.id === selectedLevel2}
                icon={CATEGORY_ICONS[category.id]}
                label={category.name}
                onClick={() => selectCategory(parentId, category.id)}
              />
            </li>
          ))}
          <li className={css.categoryItem}>
            <CategoryButton
              isSelected={showAllCategories || (!!selectedLevel1 && !isFeaturedSelected)}
              aria-expanded={showAllCategories}
              aria-controls="CardSearchBar.allCategories"
              icon={
                <>
                  <circle className={css.dot} cx="6" cy="12" r="1.6" />
                  <circle className={css.dot} cx="12" cy="12" r="1.6" />
                  <circle className={css.dot} cx="18" cy="12" r="1.6" />
                </>
              }
              label={
                <FormattedMessage
                  id={showAllCategories ? 'CardSearchFilters.less' : 'CardSearchFilters.more'}
                />
              }
              onClick={() => setShowAllCategories(show => !show)}
            />
          </li>
        </ul>
      ) : null}

      {showAllCategories ? (
        <div id="CardSearchBar.allCategories" className={css.allCategories}>
          {listingCategories.map(parent => {
            const isGroupSelected = selectedLevel1 === parent.id && !selectedLevel2;
            return (
              <div key={parent.id} className={css.categoryGroup}>
                <span className={css.categoryGroupName}>{parent.name}</span>
                <div className={css.categoryChips}>
                  <button
                    type="button"
                    className={classNames(css.categoryChip, {
                      [css.categoryChipActive]: isGroupSelected,
                    })}
                    aria-pressed={isGroupSelected}
                    onClick={() => selectCategory(parent.id)}
                  >
                    <FormattedMessage id="CardSearchFilters.allInGroup" />
                  </button>
                  {(parent.subcategories || []).map(category => {
                    const isSelected = category.id === selectedLevel2;
                    return (
                      <button
                        key={category.id}
                        type="button"
                        className={classNames(css.categoryChip, {
                          [css.categoryChipActive]: isSelected,
                        })}
                        aria-pressed={isSelected}
                        onClick={() => selectCategory(parent.id, category.id)}
                      >
                        {category.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {showListingTypes ? (
        <ListingKindButtons
          className={css.barKinds}
          urlQueryParams={urlQueryParams}
          onUpdateFilters={onUpdateFilters}
        />
      ) : null}
    </div>
  );
};
