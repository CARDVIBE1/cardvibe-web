import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useHistory, useLocation } from 'react-router-dom';

import { useRouteConfiguration } from '../../../context/routeConfigurationContext';
import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { createResourceLocatorString } from '../../../util/routes';
import useMarketplaceEntities from '../../../util/useMarketplaceEntities';
import {
  fetchOwnTradeCardsThunk,
  requestTradeThunk,
  clearTradeActionError,
} from '../../../ducks/trades.duck';

import NamedLink from '../../NamedLink/NamedLink';
import { PrimaryButton, SecondaryButton } from '../../Button/Button';
import TradeCardPicker from '../../TradeCardPicker/TradeCardPicker';

import css from './TradeRequestForm.module.css';

const MESSAGE_MAX_LENGTH = 2000;

/**
 * Propose a trade on a sale listing open to trades: one of the member's own cards open to trades
 * for this one, no money. The server checks both cards (server/api/trades/request-trade.js).
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing The wanted card
 * @param {boolean} props.isOwnListing
 * @param {number} [props.currentStock]
 * @returns {JSX.Element|null}
 */
const TradeRequestForm = props => {
  const { listing, isOwnListing, currentStock } = props;
  const dispatch = useDispatch();
  const intl = useIntl();
  const history = useHistory();
  const location = useLocation();
  const routeConfiguration = useRouteConfiguration();

  const isAuthenticated = useSelector(state => state.auth.isAuthenticated);
  const { ownCardIds, fetchOwnCardsInProgress, actionInProgress, actionError } = useSelector(
    state => state.trades
  );
  const cards = useMarketplaceEntities('ownListing', ownCardIds);
  const [isOpen, setIsOpen] = useState(false);
  const [offeredListingId, setOfferedListingId] = useState(null);
  const [message, setMessage] = useState('');
  const listingId = listing.id.uuid;
  const isTradeable = !isOwnListing && currentStock !== 0;

  useEffect(() => {
    if (isOpen && isAuthenticated && isTradeable) {
      dispatch(clearTradeActionError());
      dispatch(fetchOwnTradeCardsThunk());
    }
  }, [dispatch, isOpen, isAuthenticated, isTradeable]);

  if (!isTradeable) {
    return null;
  }

  if (!isOpen) {
    return (
      <div className={css.root}>
        <p className={css.or}>
          <FormattedMessage id="TradeRequestForm.or" />
        </p>
        <SecondaryButton type="button" onClick={() => setIsOpen(true)}>
          <FormattedMessage id="TradeRequestForm.open" />
        </SecondaryButton>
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
          <FormattedMessage id="TradeRequestForm.logIn" />
        </NamedLink>
      </div>
    );
  }

  const requestInProgress = actionInProgress === 'request';
  const requestError = actionError?.action === 'request' ? actionError : null;
  const selectedId = cards.some(c => c.id.uuid === offeredListingId) ? offeredListingId : null;

  const handleRequest = () => {
    dispatch(requestTradeThunk({ listingId, offeredListingId: selectedId, message }))
      .unwrap()
      .then(({ transactionId }) => {
        history.push(
          createResourceLocatorString('OrderDetailsPage', routeConfiguration, { id: transactionId })
        );
      })
      .catch(() => null);
  };

  return (
    <div className={css.root}>
      <p className={css.heading}>
        <FormattedMessage id="TradeRequestForm.pickCard" />
      </p>
      {fetchOwnCardsInProgress && cards.length === 0 ? (
        <p className={css.note}>
          <FormattedMessage id="TradeRequestForm.loadingCards" />
        </p>
      ) : cards.length === 0 ? (
        <p className={css.note}>
          <FormattedMessage id="TradeRequestForm.noCards" />{' '}
          <NamedLink name="NewListingPage">
            <FormattedMessage id="TradeRequestForm.addCard" />
          </NamedLink>
        </p>
      ) : (
        <TradeCardPicker
          name={`offer-for-${listingId}`}
          cards={cards}
          selectedId={selectedId}
          onSelect={setOfferedListingId}
          disabled={requestInProgress}
        />
      )}
      {cards.length > 0 ? (
        <label className={css.messageLabel}>
          <FormattedMessage id="TradeRequestForm.messageLabel" />
          <textarea
            className={css.message}
            value={message}
            maxLength={MESSAGE_MAX_LENGTH}
            rows={3}
            placeholder={intl.formatMessage({ id: 'TradeRequestForm.messagePlaceholder' })}
            onChange={e => setMessage(e.target.value)}
            disabled={requestInProgress}
          />
        </label>
      ) : null}
      {requestError ? (
        <p className={css.error} role="alert">
          <FormattedMessage id={`TradeRequestForm.error.${requestError.code}`} />
        </p>
      ) : null}
      <PrimaryButton
        type="button"
        onClick={handleRequest}
        disabled={!selectedId}
        inProgress={requestInProgress}
      >
        <FormattedMessage id="TradeRequestForm.submit" />
      </PrimaryButton>
      <p className={css.finePrint}>
        <FormattedMessage id="TradeRequestForm.finePrint" />
      </p>
    </div>
  );
};

export default TradeRequestForm;
