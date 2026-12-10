import React from 'react';
import loadable from '@loadable/component';

import { arrayOf, bool, object } from 'prop-types';
import { compose } from 'redux';
import { connect } from 'react-redux';

import { camelize } from '../../util/string';
import { propTypes } from '../../util/types';

import FallbackPage from './FallbackPage';
import HomeDashboard from './HomeDashboard/HomeDashboard';
import { ASSET_NAME } from './LandingPage.duck';
import { fetchFeaturedListings } from '../../ducks/featuredListings.duck';
import { getListingsById } from '../../ducks/marketplaceData.duck';
import { getFeaturedListingsProps } from '../../util/data';

const PageBuilder = loadable(() =>
  import(/* webpackChunkName: "PageBuilder" */ '../PageBuilder/PageBuilder')
);

const HOME_DASHBOARD_SECTION_TYPE = 'cardvibeHomeDashboard';
const sectionComponents = {
  [HOME_DASHBOARD_SECTION_TYPE]: { component: HomeDashboard },
};

/**
 * The dashboard replaces the hero section built in Console. Visitors still see the other
 * Console sections (why CardVibe, how it works); signed-in members see only the dashboard.
 */
const withHomeDashboard = (pageData, dashboardProps, isSignedIn) => {
  if (!pageData) {
    return pageData;
  }
  const dashboardSection = {
    sectionType: HOME_DASHBOARD_SECTION_TYPE,
    sectionId: 'home-dashboard',
    ...dashboardProps,
  };
  const consoleSections = isSignedIn
    ? []
    : (pageData.sections || []).filter(section => section.sectionType !== 'hero');
  return { ...pageData, sections: [dashboardSection, ...consoleSections] };
};

export const LandingPageComponent = props => {
  const {
    pageAssetsData,
    inProgress,
    error,
    currentUser,
    recentListings = [],
    recentInProgress = false,
    recentError = null,
  } = props;

  const pageData = withHomeDashboard(
    pageAssetsData?.[camelize(ASSET_NAME)]?.data,
    {
      currentUser,
      listings: recentListings,
      inProgress: recentInProgress,
      error: recentError,
    },
    !!currentUser?.id
  );

  return (
    <PageBuilder
      pageAssetsData={pageData}
      inProgress={inProgress}
      error={error}
      fallbackPage={<FallbackPage error={error} />}
      featuredListings={getFeaturedListingsProps(camelize(ASSET_NAME), props)}
      options={{ sectionComponents }}
    />
  );
};

LandingPageComponent.propTypes = {
  pageAssetsData: object,
  inProgress: bool,
  error: propTypes.error,
  currentUser: propTypes.currentUser,
  recentListings: arrayOf(propTypes.listing),
  recentInProgress: bool,
  recentError: propTypes.error,
};

const mapStateToProps = state => {
  const { pageAssetsData, inProgress, error } = state.hostedAssets || {};
  const featuredListingData = state.featuredListings || {};
  const { recentIds = [], recentInProgress, recentError } = state.LandingPage || {};
  const { currentUser } = state.user;

  const getListingEntitiesById = listingIds => getListingsById(state, listingIds);

  return {
    pageAssetsData,
    featuredListingData,
    getListingEntitiesById,
    inProgress,
    error,
    currentUser,
    recentListings: getListingsById(state, recentIds),
    recentInProgress,
    recentError,
  };
};

const mapDispatchToProps = dispatch => ({
  onFetchFeaturedListings: (sectionId, parentPage, listingImageConfig, allSections) =>
    dispatch(fetchFeaturedListings({ sectionId, parentPage, listingImageConfig, allSections })),
});

// Note: it is important that the withRouter HOC is **outside** the
// connect HOC, otherwise React Router won't rerender any Route
// components since connect implements a shouldComponentUpdate
// lifecycle hook.
//
// See: https://github.com/ReactTraining/react-router/issues/4671
const LandingPage = compose(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )
)(LandingPageComponent);

export default LandingPage;
