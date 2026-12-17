import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useHistory, useLocation } from 'react-router-dom';

import { useRouteConfiguration } from '../../../context/routeConfigurationContext';
import { FormattedMessage } from '../../../util/reactIntl';
import { createResourceLocatorString } from '../../../util/routes';
import { userDisplayNameAsString } from '../../../util/data';
import useMarketplaceEntities from '../../../util/useMarketplaceEntities';
import { isForSale, isForTrade, isKeepCard } from '../../../util/deals';
import {
  fetchOwnTradeCardsThunk,
  fetchMemberTradeCardsThunk,
  proposeDealThunk,
  clearDealActionError,
} from '../../../ducks/deals.duck';

import NamedLink from '../../NamedLink/NamedLink';
import { PrimaryButton, SecondaryButton } from '../../Button/Button';
import DealTermsEditor, {
  KIND_BUY,
  KIND_OFFER,
  KIND_SWAP,
} from '../../DealTermsEditor/DealTermsEditor';

import css from './DealPanel.module.css';

const NO_CARDS = [];

// [{ id, available }] => [{ listing, available }] for the cards that are loaded
const useCards = (entityType, cards, exceptId) => {
  const listings = useMarketplaceEntities(entityType, cards.map(c => ({ uuid: c.id })));
  const availableById = new Map(cards.map(c => [c.id, c.available]));
  return listings
    .filter(listing => listing.id.uuid !== exceptId)
    .map(listing => ({ listing, available: availableById.get(listing.id.uuid) }));
};

/**
 * A sale card's actions on the listing page: buy at the listed price, make an offer or propose
 * a trade (as the seller allows), or message the seller. Each sends an offer the seller
 * accepts, declines or answers with new terms; no money moves through CardVibe.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the card, with author and price
 * @param {boolean} props.isOwnListing
 * @param {number} props.currentStock copies available
 * @param {Function} props.onContactUser opens the message form
 * @returns {JSX.Element}
 */
const DealPanel = props => {
  const { listing, isOwnListing, currentStock, onContactUser } = props;
  const dispatch = useDispatch();
  const history = useHistory();
  const location = useLocation();
  const routeConfiguration = useRouteConfiguration();
  const listingId = listing.id.uuid;
  const authorId = listing.author?.id?.uuid;
  const otherName = userDisplayNameAsString(listing.author, '');

  const isAuthenticated = useSelector(state => state.auth.isAuthenticated);
  const {
    ownCards,
    memberCardsByUserId,
    fetchOwnCardsInProgress,
    actionInProgress,
    actionError,
  } = useSelector(state => state.deals);
  const ownCardList = useCards('ownListing', ownCards, listingId);
  const otherCardList = useCards('listing', memberCardsByUserId[authorId] || NO_CARDS, listingId);
  const [openKind, setOpenKind] = useState(null);

  const forSale = isForSale(listing);
  const forTrade = isForTrade(listing);
  const kinds = [...(forSale ? [KIND_BUY, KIND_OFFER] : []), ...(forTrade ? [KIND_SWAP] : [])];
  const isAvailable = currentStock > 0;

  useEffect(() => {
    if (openKind && isAuthenticated && forTrade) {
      dispatch(fetchOwnTradeCardsThunk());
      if (authorId) {
        dispatch(fetchMemberTradeCardsThunk(authorId));
      }
    }
  }, [dispatch, openKind, isAuthenticated, forTrade, authorId]);

  if (isOwnListing) {
    return (
      <p className={css.note}>
        <FormattedMessage
          id={isKeepCard(listing) ? 'DealPanel.ownKeepCard' : 'DealPanel.ownCard'}
        />
      </p>
    );
  }
  // A card its owner keeps (shared on their profile): no deals, only a message
  if (isKeepCard(listing)) {
    return (
      <div className={css.root}>
        <p className={css.note}>
          <FormattedMessage id="DealPanel.keepCard" values={{ otherName }} />
        </p>
        <SecondaryButton type="button" onClick={onContactUser}>
          <FormattedMessage id="DealPanel.message" />
        </SecondaryButton>
      </div>
    );
  }
  if (!isAvailable) {
    return (
      <p className={css.note}>
        <FormattedMessage id="DealPanel.unavailable" />
      </p>
    );
  }

  const open = kind => {
    dispatch(clearDealActionError());
    setOpenKind(kind);
  };

  if (!openKind) {
    return (
      <div className={css.root}>
        {forSale ? (
          <PrimaryButton type="button" onClick={() => open(KIND_BUY)}>
            <FormattedMessage id="DealPanel.buy" />
          </PrimaryButton>
        ) : null}
        {forSale ? (
          <SecondaryButton type="button" onClick={() => open(KIND_OFFER)}>
            <FormattedMessage id="DealPanel.makeOffer" />
          </SecondaryButton>
        ) : null}
        {forTrade ? (
          forSale ? (
            <SecondaryButton type="button" onClick={() => open(KIND_SWAP)}>
              <FormattedMessage id="DealPanel.proposeTrade" />
            </SecondaryButton>
          ) : (
            <PrimaryButton type="button" onClick={() => open(KIND_SWAP)}>
              <FormattedMessage id="DealPanel.proposeTrade" />
            </PrimaryButton>
          )
        ) : null}
        <SecondaryButton type="button" onClick={onContactUser}>
          <FormattedMessage id="DealPanel.message" />
        </SecondaryButton>
        <p className={css.finePrint}>
          <FormattedMessage id="DealPanel.finePrint" />
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className={css.root}>
        <NamedLink
          className={css.loginLink}
          name="LoginPage"
          to={{ state: { from: `${location.pathname}${location.search}${location.hash}` } }}
        >
          <FormattedMessage id="DealPanel.logIn" />
        </NamedLink>
      </div>
    );
  }

  const proposeError = actionError?.action === 'propose' ? actionError : null;
  const submit = ({ terms, message }) =>
    dispatch(proposeDealThunk({ listingId, terms, message, refresh: false }))
      .unwrap()
      .then(({ transactionId }) => {
        history.push(
          createResourceLocatorString('OrderDetailsPage', routeConfiguration, { id: transactionId })
        );
      })
      .catch(() => null);

  const errorNode = proposeError ? (
    <p className={css.error} role="alert">
      <FormattedMessage id={`DealPanel.error.${proposeError.code}`} />
      {proposeError.code === 'deal-already-open' && proposeError.transactionId ? (
        <>
          {' '}
          <NamedLink name="OrderDetailsPage" params={{ id: proposeError.transactionId }}>
            <FormattedMessage id="DealPanel.openDeal" />
          </NamedLink>
        </>
      ) : null}
    </p>
  ) : null;

  return (
    <div className={css.root}>
      <DealTermsEditor
        formId={`DealPanel-${listingId}`}
        mainListing={listing}
        mainAvailable={currentStock}
        role="customer"
        kinds={kinds}
        initialKind={openKind}
        ownCards={ownCardList}
        otherCards={otherCardList}
        loadingCards={fetchOwnCardsInProgress}
        otherName={otherName}
        onSubmit={submit}
        submitTextId="DealPanel.send"
        inProgress={actionInProgress === 'propose'}
        onCancel={() => setOpenKind(null)}
        error={errorNode}
        emptyOwnCards={
          <>
            <FormattedMessage id="DealPanel.noTradeCards" />{' '}
            <NamedLink name="NewListingPage">
              <FormattedMessage id="DealPanel.addCard" />
            </NamedLink>
          </>
        }
      />
    </div>
  );
};

export default DealPanel;
