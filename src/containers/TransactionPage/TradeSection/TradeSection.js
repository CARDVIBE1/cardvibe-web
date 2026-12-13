import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { getTradeState, CANCEL_AFTER_MS } from '../../../util/trades';
import { transitions as tradeTransitions } from '../../../transactions/transactionProcessTrade';
import useMarketplaceEntities from '../../../util/useMarketplaceEntities';
import {
  fetchTradeDetailsThunk,
  fetchOwnTradeCardsThunk,
  fetchMemberTradeCardsThunk,
  acceptTradeThunk,
  requestTradeChangesThunk,
  updateTradeOfferThunk,
  transitionTradeThunk,
  cancelTradeThunk,
  vouchTradeThunk,
  clearTradeActionError,
} from '../../../ducks/trades.duck';

import {
  AspectRatioWrapper,
  ResponsiveImage,
  NamedLink,
  PrimaryButton,
  SecondaryButton,
  InlineTextButton,
} from '../../../components';
import TradeCardPicker from '../../../components/TradeCardPicker/TradeCardPicker';

import css from './TradeSection.module.css';

// ICU select options can't contain '-', so 'not-vouch' becomes 'notVouch' in messages
const vouchMessageValue = vouch =>
  vouch === 'not-vouch' ? 'notVouch' : vouch === 'vouch' ? 'vouch' : 'none';

const NO_IDS = [];
const NEGOTIATION_STATES = ['requested', 'changes-requested'];
const ENDED_BEFORE_ACCEPT_STATES = ['declined', 'withdrawn', 'expired'];
// After the card was sent: the member it went to can vouch, until the window closes
const SENT_STATES = ['sent', 'vouched', 'vouch-expired'];

const CardTile = ({ labelId, listing }) => {
  const title = listing?.attributes?.title;
  const image = listing?.images?.[0];
  const content = (
    <>
      <AspectRatioWrapper className={css.cardImage} width={3} height={4}>
        {image ? (
          <ResponsiveImage
            rootClassName={css.image}
            alt={title}
            image={image}
            variants={['listing-card', 'listing-card-2x']}
            sizes="160px"
          />
        ) : null}
      </AspectRatioWrapper>
      <span className={css.cardTitle}>{title || '…'}</span>
    </>
  );
  return (
    <div className={css.card}>
      <p className={css.cardLabel}>
        <FormattedMessage id={labelId} />
      </p>
      {listing ? (
        <NamedLink
          className={css.cardLink}
          name="ListingPageCanonical"
          params={{ id: listing.id.uuid }}
        >
          {content}
        </NamedLink>
      ) : (
        <div className={css.cardLink}>{content}</div>
      )}
    </div>
  );
};

const ActionError = ({ error }) =>
  error ? (
    <p className={css.error} role="alert">
      <FormattedMessage id={`TradeSection.error.${error.code}`} />
    </p>
  ) : null;

// The proposer's or the owner's choice of card while negotiating
const CardChoice = props => {
  const {
    cards,
    highlightId,
    submitTextId,
    optional = false,
    inProgress,
    onSubmit,
    onCancel,
    emptyMessage,
  } = props;
  const [selectedId, setSelectedId] = useState(null);
  return (
    <div className={css.choice}>
      {cards.length > 0 ? (
        <TradeCardPicker
          name="trade-card-choice"
          cards={cards}
          selectedId={selectedId}
          onSelect={setSelectedId}
          highlightId={highlightId}
          disabled={inProgress}
        />
      ) : (
        <p className={css.note}>
          {emptyMessage || <FormattedMessage id="TradeSection.noCardsToChoose" />}
        </p>
      )}
      <div className={css.buttons}>
        <PrimaryButton
          type="button"
          onClick={() => onSubmit(selectedId)}
          disabled={!optional && !selectedId}
          inProgress={inProgress}
        >
          <FormattedMessage id={submitTextId} />
        </PrimaryButton>
        {onCancel ? (
          <InlineTextButton type="button" onClick={onCancel}>
            <FormattedMessage id="TradeSection.cancel" />
          </InlineTextButton>
        ) : null}
      </div>
    </div>
  );
};

/**
 * Negotiation: the owner accepts, declines or asks for a different card; the proposer waits,
 * offers another card or withdraws.
 */
const Negotiation = props => {
  const { transaction, isOwner, tradeState, requestedListingId, otherName } = props;
  const dispatch = useDispatch();
  const { actionInProgress, actionError, ownCardIds, memberCardIdsByUserId } = useSelector(
    state => state.trades
  );
  const tradeId = transaction.id.uuid;
  const proposerId = transaction.customer?.id?.uuid;
  // The card on offer now isn't a different one, so neither picker lists it
  const offeredId = transaction.attributes.metadata?.offeredListingId;
  const notOffered = card => card.id.uuid !== offeredId;
  const ownCards = useMarketplaceEntities('ownListing', ownCardIds).filter(notOffered);
  const proposerCards = useMarketplaceEntities(
    'listing',
    memberCardIdsByUserId[proposerId] || NO_IDS
  ).filter(notOffered);
  const [isAskingForChanges, setIsAskingForChanges] = useState(false);
  const isRequested = tradeState === 'requested';
  const isChangesRequested = tradeState === 'changes-requested';

  useEffect(() => {
    if (!isOwner && isChangesRequested) {
      dispatch(fetchOwnTradeCardsThunk());
    }
  }, [dispatch, isOwner, isChangesRequested]);

  const run = thunk =>
    dispatch(thunk)
      .unwrap()
      .catch(() => null);
  const transition = name =>
    run(transitionTradeThunk({ transactionId: transaction.id, transition: name, tradeId }));

  if (isOwner && isRequested) {
    if (isAskingForChanges) {
      return (
        <div className={css.block}>
          <p className={css.text}>
            <FormattedMessage id="TradeSection.askForChangesInfo" values={{ otherName }} />
          </p>
          <CardChoice
            cards={proposerCards}
            optional
            submitTextId="TradeSection.sendChangeRequest"
            inProgress={actionInProgress === 'requestChanges'}
            onSubmit={requestedId =>
              run(
                requestTradeChangesThunk({
                  transactionId: tradeId,
                  requestedListingId: requestedId,
                  tradeId,
                })
              ).then(() => setIsAskingForChanges(false))
            }
            onCancel={() => setIsAskingForChanges(false)}
          />
          <ActionError error={actionError} />
        </div>
      );
    }
    return (
      <div className={css.block}>
        <p className={css.text}>
          <FormattedMessage id="TradeSection.ownerRequestedInfo" values={{ otherName }} />
        </p>
        <div className={css.buttons}>
          <PrimaryButton
            type="button"
            onClick={() => run(acceptTradeThunk({ transactionId: tradeId, tradeId }))}
            inProgress={actionInProgress === 'accept'}
            disabled={!!actionInProgress}
          >
            <FormattedMessage id="TradeSection.accept" />
          </PrimaryButton>
          <SecondaryButton
            type="button"
            onClick={() => {
              dispatch(clearTradeActionError());
              dispatch(fetchMemberTradeCardsThunk(proposerId));
              setIsAskingForChanges(true);
            }}
            disabled={!!actionInProgress}
          >
            <FormattedMessage id="TradeSection.askForChanges" />
          </SecondaryButton>
          <InlineTextButton
            type="button"
            className={css.declineButton}
            onClick={() => transition(tradeTransitions.DECLINE)}
            disabled={!!actionInProgress}
          >
            <FormattedMessage id="TradeSection.decline" />
          </InlineTextButton>
        </div>
        <ActionError error={actionError} />
      </div>
    );
  }

  if (!isOwner && isChangesRequested) {
    return (
      <div className={css.block}>
        <p className={css.text}>
          <FormattedMessage id="TradeSection.proposerChangesInfo" values={{ otherName }} />
        </p>
        <CardChoice
          cards={ownCards}
          highlightId={requestedListingId}
          submitTextId="TradeSection.updateOffer"
          emptyMessage={
            <>
              <FormattedMessage id="TradeSection.noOtherCard" />{' '}
              <NamedLink name="NewListingPage">
                <FormattedMessage id="TradeSection.addCard" />
              </NamedLink>
            </>
          }
          inProgress={actionInProgress === 'updateOffer'}
          onSubmit={offeredListingId =>
            run(updateTradeOfferThunk({ transactionId: tradeId, offeredListingId, tradeId }))
          }
        />
        <InlineTextButton
          type="button"
          className={css.declineButton}
          onClick={() => transition(tradeTransitions.WITHDRAW_AFTER_CHANGES_REQUESTED)}
          disabled={!!actionInProgress}
        >
          <FormattedMessage id="TradeSection.withdraw" />
        </InlineTextButton>
        <ActionError error={actionError} />
      </div>
    );
  }

  // Waiting for the other member
  const withdrawOrDecline = isOwner
    ? tradeTransitions.DECLINE_AFTER_CHANGES_REQUESTED
    : tradeTransitions.WITHDRAW;
  return (
    <div className={css.block}>
      <p className={css.text}>
        <FormattedMessage
          id={isOwner ? 'TradeSection.ownerWaitingInfo' : 'TradeSection.proposerWaitingInfo'}
          values={{ otherName }}
        />
      </p>
      <InlineTextButton
        type="button"
        className={css.declineButton}
        onClick={() => transition(withdrawOrDecline)}
        disabled={!!actionInProgress}
      >
        <FormattedMessage id={isOwner ? 'TradeSection.decline' : 'TradeSection.withdraw'} />
      </InlineTextButton>
      <ActionError error={actionError} />
    </div>
  );
};

/**
 * The member's own card: mark it sent.
 */
const OutgoingCard = ({ tradeId, outgoingTx, card, otherName }) => {
  const dispatch = useDispatch();
  const { actionInProgress } = useSelector(state => state.trades);
  const state = getTradeState(outgoingTx);
  const vouch = outgoingTx?.attributes?.metadata?.vouchByCustomer;
  const title = card?.attributes?.title || '…';
  const markSent = () =>
    dispatch(
      transitionTradeThunk({
        transactionId: outgoingTx.id,
        transition: tradeTransitions.MARK_SENT,
        tradeId,
      })
    )
      .unwrap()
      .catch(() => null);

  return (
    <div className={css.step}>
      <p className={css.stepTitle}>
        <FormattedMessage id="TradeSection.outgoingTitle" values={{ card: title, otherName }} />
      </p>
      {state === 'accepted' ? (
        <>
          <p className={css.note}>
            <FormattedMessage id="TradeSection.outgoingSendInfo" values={{ otherName }} />
          </p>
          <div className={css.buttons}>
            <PrimaryButton
              type="button"
              onClick={markSent}
              inProgress={actionInProgress === 'transition'}
              disabled={!!actionInProgress}
            >
              <FormattedMessage id="TradeSection.markSent" />
            </PrimaryButton>
          </div>
        </>
      ) : (
        <p className={css.note}>
          <FormattedMessage
            id={`TradeSection.outgoingStatus.${state || 'unknown'}`}
            values={{ otherName, vouch: vouchMessageValue(vouch) }}
          />
        </p>
      )}
    </div>
  );
};

/**
 * The other member's card: once they mark it sent, the member vouches or not.
 */
const IncomingCard = ({ tradeId, incomingTx, card, otherName }) => {
  const dispatch = useDispatch();
  const { actionInProgress } = useSelector(state => state.trades);
  const state = getTradeState(incomingTx);
  const vouch = incomingTx?.attributes?.metadata?.vouchByCustomer;
  const title = card?.attributes?.title || '…';
  const sendVouch = value =>
    dispatch(vouchTradeThunk({ transactionId: incomingTx.id.uuid, value, tradeId }))
      .unwrap()
      .catch(() => null);

  return (
    <div className={css.step}>
      <p className={css.stepTitle}>
        <FormattedMessage id="TradeSection.incomingTitle" values={{ card: title, otherName }} />
      </p>
      {state === 'sent' ? (
        <>
          <p className={css.note}>
            <FormattedMessage id="TradeSection.incomingVouchInfo" values={{ otherName }} />
          </p>
          <div className={css.buttons}>
            <PrimaryButton
              type="button"
              onClick={() => sendVouch('vouch')}
              inProgress={actionInProgress === 'vouch'}
              disabled={!!actionInProgress}
            >
              <FormattedMessage id="TransactionPage.CardVibe.vouchButton" />
            </PrimaryButton>
            <SecondaryButton
              type="button"
              onClick={() => sendVouch('not-vouch')}
              disabled={!!actionInProgress}
            >
              <FormattedMessage id="TransactionPage.CardVibe.notVouchButton" />
            </SecondaryButton>
          </div>
        </>
      ) : (
        <p className={css.note}>
          <FormattedMessage
            id={`TradeSection.incomingStatus.${state || 'unknown'}`}
            values={{ otherName, vouch: vouchMessageValue(vouch) }}
          />
        </p>
      )}
    </div>
  );
};

/**
 * Cancelling an accepted trade when a card wasn't sent: open 7 days after acceptance, and only
 * while the other member's card hasn't been sent.
 */
const CancelTrade = ({ tradeId, acceptedAt, iSent, otherName }) => {
  const dispatch = useDispatch();
  const intl = useIntl();
  const { actionInProgress } = useSelector(state => state.trades);
  const [isConfirming, setIsConfirming] = useState(false);
  const availableAt = acceptedAt ? Date.parse(acceptedAt) + CANCEL_AFTER_MS : NaN;
  if (Number.isNaN(availableAt)) {
    return null;
  }
  if (Date.now() < availableAt) {
    const date = intl.formatDate(new Date(availableAt), { day: 'numeric', month: 'short' });
    return (
      <p className={css.note}>
        <FormattedMessage id="TradeSection.cancelLater" values={{ date, otherName }} />
      </p>
    );
  }
  const cancel = () =>
    dispatch(cancelTradeThunk({ transactionId: tradeId, tradeId }))
      .unwrap()
      .catch(() => null);
  return (
    <div className={css.block}>
      <p className={css.note}>
        <FormattedMessage
          id={iSent ? 'TradeSection.cancelInfoSent' : 'TradeSection.cancelInfo'}
          values={{ otherName }}
        />
      </p>
      {isConfirming ? (
        <div className={css.buttons}>
          <PrimaryButton
            type="button"
            onClick={cancel}
            inProgress={actionInProgress === 'cancel'}
            disabled={!!actionInProgress}
          >
            <FormattedMessage id="TradeSection.cancelConfirm" />
          </PrimaryButton>
          <InlineTextButton type="button" onClick={() => setIsConfirming(false)}>
            <FormattedMessage id="TradeSection.cancelKeep" />
          </InlineTextButton>
        </div>
      ) : (
        <InlineTextButton
          type="button"
          className={css.declineButton}
          onClick={() => setIsConfirming(true)}
          disabled={!!actionInProgress}
        >
          <FormattedMessage id="TradeSection.cancelTrade" />
        </InlineTextButton>
      )}
    </div>
  );
};

// The other card and the linked transaction, loaded again when the trade moves on, e.g. a new
// offer, or T2 after accepting
const useTradeDetails = transaction => {
  const dispatch = useDispatch();
  const tradeId = transaction.id.uuid;
  const lastTransition = transaction.attributes.lastTransition;
  const details = useSelector(state => state.trades.detailsByTradeId[tradeId]) || {};
  const [offeredListing] = useMarketplaceEntities('listing', [details.offeredListingId]);
  const [returnTx] = useMarketplaceEntities('transaction', [details.returnId]);

  useEffect(() => {
    dispatch(fetchTradeDetailsThunk(transaction));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, tradeId, lastTransition]);

  return { offeredListing, returnTx };
};

/**
 * The trade on the trade page (T1): both cards, the negotiation and, once accepted, sending the
 * cards and vouching. The linked transaction (T2) is loaded from the trade's metadata; it has no
 * page of its own.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.transaction The trade (T1), with listing, customer and provider
 * @param {'customer'|'provider'} props.transactionRole
 * @returns {JSX.Element}
 */
const TradeSection = props => {
  const { transaction, transactionRole } = props;
  const dispatch = useDispatch();
  const { actionError } = useSelector(state => state.trades);
  const tradeId = transaction.id.uuid;
  const metadata = transaction.attributes.metadata || {};

  // The last action's error is shared by every trade: clear one left from another trade
  useEffect(() => {
    dispatch(clearTradeActionError());
  }, [dispatch, tradeId]);

  const { offeredListing, returnTx } = useTradeDetails(transaction);

  const isOwner = transactionRole === 'provider';
  const otherParty = isOwner ? transaction.customer : transaction.provider;
  const otherName = otherParty?.attributes?.profile?.displayName || '';
  // Until the details load again after a new offer, the old card isn't shown
  const offeredCard =
    offeredListing?.id?.uuid === metadata.offeredListingId ? offeredListing : null;
  const incomingCard = isOwner ? offeredCard : transaction.listing;
  const outgoingCard = isOwner ? transaction.listing : offeredCard;

  const tradeState = getTradeState(transaction);
  const isNegotiating = NEGOTIATION_STATES.includes(tradeState);
  const endedBeforeAccept = ENDED_BEFORE_ACCEPT_STATES.includes(tradeState);
  // The member sends their card on the transaction where they are the provider
  const outgoingTx = isOwner ? transaction : returnTx;
  const incomingTx = isOwner ? returnTx : transaction;
  const outgoingState = getTradeState(outgoingTx);
  const incomingState = getTradeState(incomingTx);
  const isAccepted = !isNegotiating && !endedBeforeAccept && !!returnTx;
  const iSent = SENT_STATES.includes(outgoingState);
  const isCancelled = [outgoingState, incomingState].includes('cancelled');
  const canCancel = isAccepted && !isCancelled && incomingState === 'accepted';
  const FINISHED = ['vouched', 'vouch-expired'];
  const isFinished = FINISHED.includes(outgoingState) && FINISHED.includes(incomingState);

  return (
    <section className={css.root}>
      <div className={css.cards}>
        <CardTile labelId="TradeSection.youGet" listing={incomingCard} />
        <span className={css.swap} aria-hidden="true">
          ⇄
        </span>
        <CardTile labelId="TradeSection.youGive" listing={outgoingCard} />
      </div>

      {isNegotiating ? (
        <Negotiation
          transaction={transaction}
          isOwner={isOwner}
          tradeState={tradeState}
          requestedListingId={metadata.requestedListingId}
          otherName={otherName}
        />
      ) : null}

      {endedBeforeAccept ? (
        <p className={css.note}>
          <FormattedMessage id={`TradeSection.ended.${tradeState}`} values={{ otherName }} />
        </p>
      ) : null}

      {isAccepted ? (
        <>
          {isCancelled ? (
            <p className={css.note}>
              <FormattedMessage id="TradeSection.cancelled" values={{ otherName }} />
            </p>
          ) : (
            <p className={css.note}>
              <FormattedMessage
                id={isFinished ? 'TradeSection.completed' : 'TradeSection.acceptedInfo'}
                values={{ otherName }}
              />
            </p>
          )}
          <div className={css.steps}>
            <OutgoingCard
              tradeId={tradeId}
              outgoingTx={outgoingTx}
              card={outgoingCard}
              otherName={otherName}
            />
            <IncomingCard
              tradeId={tradeId}
              incomingTx={incomingTx}
              card={incomingCard}
              otherName={otherName}
            />
          </div>
          {canCancel ? (
            <CancelTrade
              tradeId={tradeId}
              acceptedAt={metadata.acceptedAt}
              iSent={iSent}
              otherName={otherName}
            />
          ) : null}
          {!isNegotiating ? <ActionError error={actionError} /> : null}
        </>
      ) : null}
    </section>
  );
};

export default TradeSection;
