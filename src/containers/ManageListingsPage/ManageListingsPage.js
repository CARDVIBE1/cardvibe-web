import React, { useEffect } from 'react';
import { useHistory } from 'react-router-dom';
import { compose } from 'redux';
import { connect } from 'react-redux';

import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { pathByRouteName } from '../../util/routes';
import { showCreateListingLinkForUser } from '../../util/userHelpers';
import { NO_ACCESS_PAGE_POST_LISTINGS } from '../../util/urlHelpers';
import { isErrorNoPermissionToPostListings } from '../../util/errors';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import { H3, Page, UserNav, LayoutSingleColumn } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import { getOwnListingsById, updateCollectionCard } from './ManageListingsPage.duck';
import MyCollection from './MyCollection/MyCollection';
import css from './ManageListingsPage.module.css';

const NO_LISTINGS = [];

/**
 * CardVibe: My Card Collection. Every card the member owns is a listing; this page shows them by
 * status (for sale, for trade, keep, sold & traded) and lets the member change a card's status,
 * share a Keep card on their profile, edit or remove it.
 *
 * @component
 * @param {Object} props
 * @param {propTypes.currentUser} props.currentUser
 * @param {propTypes.ownListing[]} props.listings all the member's listings
 * @param {propTypes.pagination} props.pagination
 * @param {boolean} props.queryInProgress
 * @param {propTypes.error} props.queryListingsError
 * @param {Object|null} props.updatingCard
 * @param {Object|null} props.updateCardError
 * @param {Function} props.onUpdateCard
 * @param {boolean} props.scrollingDisabled
 * @returns {JSX.Element} My Collection page
 */
export const ManageListingsPageComponent = props => {
  const history = useHistory();
  const routeConfiguration = useRouteConfiguration();
  const config = useConfiguration();
  const intl = useIntl();

  const {
    currentUser,
    listings = NO_LISTINGS,
    pagination,
    queryInProgress,
    queryListingsError,
    updatingCard,
    updateCardError,
    onUpdateCard,
    scrollingDisabled,
  } = props;

  // A member without posting rights can't put a card on the market
  useEffect(() => {
    if (isErrorNoPermissionToPostListings(updateCardError?.error)) {
      const noAccessPagePath = pathByRouteName('NoAccessPage', routeConfiguration, {
        missingAccessRight: NO_ACCESS_PAGE_POST_LISTINGS,
      });
      history.push(noAccessPagePath);
    }
  }, [updateCardError]);

  const listingsAreLoaded = !queryInProgress && !!pagination && pagination.totalItems != null;
  const showManageListingsLink = showCreateListingLinkForUser(config, currentUser);

  return (
    <Page
      title={intl.formatMessage({ id: 'MyCollection.pageTitle' })}
      scrollingDisabled={scrollingDisabled}
    >
      <LayoutSingleColumn
        topbar={
          <>
            <TopbarContainer />
            <UserNav
              currentPage="ManageListingsPage"
              showManageListingsLink={showManageListingsLink}
            />
          </>
        }
        footer={<FooterContainer />}
      >
        {queryInProgress ? (
          <div className={css.messagePanel}>
            <H3 as="h2" className={css.heading}>
              <FormattedMessage id="MyCollection.loading" />
            </H3>
          </div>
        ) : null}
        {queryListingsError ? (
          <div className={css.messagePanel}>
            <H3 as="h2" className={css.heading}>
              <FormattedMessage id="MyCollection.loadFailed" />
            </H3>
          </div>
        ) : null}
        {queryInProgress || queryListingsError ? null : (
          <MyCollection
            listings={listings}
            listingsAreLoaded={listingsAreLoaded}
            categories={config.categoryConfiguration?.categories || []}
            layout={config.layout.listingImage}
            updatingCard={updatingCard}
            updateCardError={updateCardError}
            onUpdateCard={onUpdateCard}
          />
        )}
      </LayoutSingleColumn>
    </Page>
  );
};

const mapStateToProps = state => {
  const { currentUser } = state.user;
  const {
    currentPageResultIds,
    pagination,
    queryInProgress,
    queryListingsError,
    updatingCard,
    updateCardError,
  } = state.ManageListingsPage;
  const listings = getOwnListingsById(state, currentPageResultIds);
  return {
    currentUser,
    listings,
    pagination,
    queryInProgress,
    queryListingsError,
    updatingCard,
    updateCardError,
    scrollingDisabled: isScrollingDisabled(state),
  };
};

const mapDispatchToProps = dispatch => ({
  onUpdateCard: arg => dispatch(updateCollectionCard(arg)),
});

const ManageListingsPage = compose(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )
)(ManageListingsPageComponent);

export default ManageListingsPage;
