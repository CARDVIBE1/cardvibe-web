import React, { useEffect, useId, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { formatMoney } from '../../../util/currency';
import { types as sdkTypes } from '../../../util/sdkLoader';
import useMarketplaceEntities from '../../../util/useMarketplaceEntities';
import {
  CUSTOMER,
  PROVIDER,
  otherRole,
  getDealState,
  termsOf,
  isAuctionTransaction,
  isForSale,
  isForTrade,
} from '../../../util/deals';
import { transitions as dealTransitions } from '../../../transactions/transactionProcessDeal';
import {
  fetchDealCardsThunk,
  fetchOwnTradeCardsThunk,
  fetchMemberTradeCardsThunk,
  proposeDealThunk,
  counterDealThunk,
  acceptDealThunk,
  transitionDealThunk,
  markDealSentThunk,
  reportDealProblemThunk,
  cancelDealThunk,
  keepDealThunk,
  clearDealActionError,
} from '../../../ducks/deals.duck';

import {
  AspectRatioWrapper,
  ResponsiveImage,
  NamedLink,
  PrimaryButton,
  SecondaryButton,
  InlineTextButton,
} from '../../../components';
import DealTermsEditor, {
  KIND_OFFER,
  KIND_SWAP,
} from '../../../components/DealTermsEditor/DealTermsEditor';

import css from './DealSection.module.css';

const { Money } = sdkTypes;

const NO_CARDS = [];
const NEGOTIATION_STATES = ['inquiry', 'proposed', 'countered'];
const ENDED_STATES = ['declined', 'withdrawn', 'expired'];
// The deal is agreed and being exchanged (an auction win is agreed when the auction ends)
const EXCHANGE_STATES = [
  'accepted',
  'bid-accepted',
  'confirmed-by-customer',
  'confirmed-by-provider',
];
const COMPLETED_STATES = ['completed', 'vouched-by-customer', 'vouched-by-provider', 'vouched'];
const TRACKING_MAX_LENGTH = 100;
const REASON_MAX_LENGTH = 1000;

// The member confirms what they received: the first or the second confirmation
const confirmTransition = (state, role) => {
  if (state === `confirmed-by-${otherRole(role)}`) {
    return role === CUSTOMER
      ? dealTransitions.CONFIRM_2_BY_CUSTOMER
      : dealTransitions.CONFIRM_2_BY_PROVIDER;
  }
  return role === CUSTOMER
    ? dealTransitions.CONFIRM_BY_CUSTOMER
    : dealTransitions.CONFIRM_BY_PROVIDER;
};

const ActionError = ({ error }) =>
  error ? (
    <p className={css.error} role="alert">
      <FormattedMessage id={`DealSection.error.${error.code}`} />
    </p>
  ) : null;

// [{ listingId, quantity }] => tiles for the cards that are loaded
const CardList = ({ items, cardsById, emptyId }) => {
  if (!items || items.length === 0) {
    return emptyId ? (
      <p className={css.note}>
        <FormattedMessage id={emptyId} />
      </p>
    ) : null;
  }
  return (
    <ul className={css.cardList}>
      {items.map(({ listingId, quantity }) => {
        const listing = cardsById.get(listingId);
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
                  sizes="64px"
                />
              ) : null}
            </AspectRatioWrapper>
            <span className={css.cardTitle}>
              {title || <FormattedMessage id="DealSection.cardUnavailable" />}
              {quantity > 1 ? (
                <span className={css.quantity}>
                  <FormattedMessage id="DealSection.quantity" values={{ count: quantity }} />
                </span>
              ) : null}
            </span>
          </>
        );
        return (
          <li key={listingId}>
            {listing ? (
              <NamedLink
                className={css.cardLink}
                name="ListingPageCanonical"
                params={{ id: listingId }}
              >
                {content}
              </NamedLink>
            ) : (
              <div className={css.cardLink}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

/**
 * The terms as the member sees them: what they get, what they give, and the cash.
 */
const Terms = ({ terms, role, cardsById, otherName, isAuction }) => {
  const intl = useIntl();
  const ownItems = role === CUSTOMER ? terms.customerItems : terms.providerItems;
  const otherItems = role === CUSTOMER ? terms.providerItems : terms.customerItems;
  const cash = terms.cash;
  const amount = cash ? formatMoney(intl, new Money(cash.amount, cash.currency)) : null;
  const cashId = !cash
    ? null
    : cash.from === role
    ? 'DealSection.cashYouPay'
    : 'DealSection.cashTheyPay';
  return (
    <div className={css.terms}>
      <div className={css.side}>
        <p className={css.sideTitle}>
          <FormattedMessage id="DealSection.youGet" />
        </p>
        <CardList items={otherItems} cardsById={cardsById} />
        {cash && cash.from !== role ? (
          <p className={css.cash}>
            <FormattedMessage id={cashId} values={{ amount, otherName }} />
          </p>
        ) : null}
      </div>
      <div className={css.side}>
        <p className={css.sideTitle}>
          <FormattedMessage id="DealSection.youGive" />
        </p>
        <CardList items={ownItems} cardsById={cardsById} />
        {cash && cash.from === role ? (
          <p className={css.cash}>
            <FormattedMessage id={cashId} values={{ amount, otherName }} />
          </p>
        ) : null}
      </div>
      <p className={css.note}>
        <FormattedMessage
          id={isAuction ? 'DealSection.auctionTermsNote' : 'DealSection.termsNote'}
          values={{ otherName }}
        />
      </p>
    </div>
  );
};

/**
 * Offers and replies: the member whose turn it is accepts, declines or replies with new terms;
 * the other waits or withdraws. In a conversation (inquiry), the buyer makes the first offer.
 */
const Negotiation = props => {
  const { transaction, role, dealState, terms, otherName } = props;
  const dispatch = useDispatch();
  const { actionInProgress, actionError, ownCards, memberCardsByUserId } = useSelector(
    state => state.deals
  );
  const [isEditing, setIsEditing] = useState(false);
  const transactionId = transaction.id.uuid;
  const listing = transaction.listing;
  const mainId = listing?.id?.uuid;
  const otherId = (role === CUSTOMER ? transaction.provider : transaction.customer)?.id?.uuid;
  const isInquiry = dealState === 'inquiry';
  const myTurn =
    (dealState === 'proposed' && role === PROVIDER) ||
    (dealState === 'countered' && role === CUSTOMER) ||
    (isInquiry && role === CUSTOMER);
  const forSale = isForSale(listing);
  const forTrade = isForTrade(listing);
  const kinds = [...(forSale ? [KIND_OFFER] : []), ...(forTrade ? [KIND_SWAP] : [])];

  const ownIds = ownCards.map(c => ({ uuid: c.id }));
  const otherCardsRaw = memberCardsByUserId[otherId] || NO_CARDS;
  const ownListings = useMarketplaceEntities('ownListing', ownIds);
  const otherListings = useMarketplaceEntities('listing', otherCardsRaw.map(c => ({ uuid: c.id })));
  const availableById = new Map([...ownCards, ...otherCardsRaw].map(c => [c.id, c.available]));
  const toEntries = listings =>
    listings
      .filter(l => l.id.uuid !== mainId)
      .map(listing => ({ listing, available: availableById.get(listing.id.uuid) }));

  const run = thunk =>
    dispatch(thunk)
      .unwrap()
      .then(() => setIsEditing(false))
      .catch(() => null);
  const transition = name => run(transitionDealThunk({ transactionId, transition: name }));

  const openEditor = () => {
    dispatch(clearDealActionError());
    if (forTrade) {
      dispatch(fetchOwnTradeCardsThunk());
      if (otherId) {
        dispatch(fetchMemberTradeCardsThunk(otherId));
      }
    }
    setIsEditing(true);
  };

  if (isEditing && listing && kinds.length > 0) {
    const mainAvailable = listing.currentStock?.attributes?.quantity || 1;
    return (
      <div className={css.block}>
        <DealTermsEditor
          formId={`DealSection-${transactionId}`}
          mainListing={listing}
          mainAvailable={Math.max(mainAvailable, 1)}
          role={role}
          kinds={kinds}
          initialTerms={isInquiry ? null : terms}
          ownCards={toEntries(ownListings)}
          otherCards={toEntries(otherListings)}
          otherName={otherName}
          onSubmit={({ terms: newTerms, message }) =>
            run(
              isInquiry
                ? proposeDealThunk({ listingId: mainId, terms: newTerms, message, transactionId })
                : counterDealThunk({ transactionId, terms: newTerms, message })
            )
          }
          submitTextId={isInquiry ? 'DealSection.sendOffer' : 'DealSection.sendNewTerms'}
          inProgress={actionInProgress === 'propose' || actionInProgress === 'counter'}
          onCancel={() => setIsEditing(false)}
          error={<ActionError error={actionError} />}
          emptyOwnCards={<FormattedMessage id="DealSection.noTradeCards" />}
        />
      </div>
    );
  }

  if (isInquiry) {
    return role === CUSTOMER && kinds.length > 0 ? (
      <div className={css.block}>
        <div className={css.buttons}>
          <PrimaryButton type="button" onClick={openEditor}>
            <FormattedMessage id="DealSection.makeOffer" />
          </PrimaryButton>
        </div>
      </div>
    ) : (
      <p className={css.note}>
        <FormattedMessage id="DealSection.inquiryProvider" values={{ otherName }} />
      </p>
    );
  }

  if (myTurn) {
    const declineTransition =
      dealState === 'proposed' ? dealTransitions.DECLINE : dealTransitions.DECLINE_COUNTER;
    return (
      <div className={css.block}>
        <p className={css.text}>
          <FormattedMessage
            id={
              dealState === 'proposed' ? 'DealSection.proposedToYou' : 'DealSection.counteredToYou'
            }
            values={{ otherName }}
          />
        </p>
        <div className={css.buttons}>
          <PrimaryButton
            type="button"
            onClick={() => run(acceptDealThunk({ transactionId }))}
            inProgress={actionInProgress === 'accept'}
            disabled={!!actionInProgress}
          >
            <FormattedMessage id="DealSection.accept" />
          </PrimaryButton>
          {kinds.length > 0 ? (
            <SecondaryButton type="button" onClick={openEditor} disabled={!!actionInProgress}>
              <FormattedMessage id="DealSection.newTerms" />
            </SecondaryButton>
          ) : null}
          <InlineTextButton
            type="button"
            className={css.declineButton}
            onClick={() => transition(declineTransition)}
            disabled={!!actionInProgress}
          >
            <FormattedMessage id="DealSection.decline" />
          </InlineTextButton>
        </div>
        <ActionError error={actionError} />
      </div>
    );
  }

  const withdrawTransition =
    dealState === 'proposed' ? dealTransitions.WITHDRAW : dealTransitions.WITHDRAW_COUNTER;
  return (
    <div className={css.block}>
      <p className={css.text}>
        <FormattedMessage id="DealSection.waiting" values={{ otherName }} />
      </p>
      <InlineTextButton
        type="button"
        className={css.declineButton}
        onClick={() => transition(withdrawTransition)}
        disabled={!!actionInProgress}
      >
        <FormattedMessage id="DealSection.withdraw" />
      </InlineTextButton>
      <ActionError error={actionError} />
    </div>
  );
};

const SentStatus = ({ sent, labelId, otherName }) => (
  <p className={css.note}>
    <FormattedMessage
      id={sent ? `${labelId}.sent` : `${labelId}.notSent`}
      values={{
        otherName,
        tracking: sent?.tracking || '',
        hasTracking: sent?.tracking ? 'yes' : 'no',
      }}
    />
  </p>
);

/**
 * After the deal is agreed: the members arrange payment and postage in the messages, mark their
 * side sent, then both confirm what they received. Either can report a problem; before anything
 * was sent, both can agree to cancel.
 */
const Exchange = props => {
  const trackingId = useId();
  const reasonId = useId();
  const { transaction, role, dealState, otherName } = props;
  const dispatch = useDispatch();
  const { actionInProgress, actionError } = useSelector(state => state.deals);
  const [tracking, setTracking] = useState('');
  const [isReporting, setIsReporting] = useState(false);
  const [reason, setReason] = useState('');
  const transactionId = transaction.id.uuid;
  const metadata = transaction.attributes.metadata || {};
  const sentKey = r => (r === CUSTOMER ? 'sentByCustomer' : 'sentByProvider');
  const mySent = metadata[sentKey(role)];
  const theirSent = metadata[sentKey(otherRole(role))];
  const iConfirmed = dealState === `confirmed-by-${role}`;
  const theyConfirmed = dealState === `confirmed-by-${otherRole(role)}`;
  const isAgreed = dealState === 'accepted' || dealState === 'bid-accepted';
  const canCancel = isAgreed && !mySent && !theirSent;
  const cancelRequestedBy = metadata.cancelRequestedBy;

  const run = thunk =>
    dispatch(thunk)
      .unwrap()
      .catch(() => null);

  return (
    <div className={css.block}>
      <p className={css.text}>
        <FormattedMessage id="DealSection.agreedInfo" values={{ otherName }} />
      </p>

      <div className={css.step}>
        <p className={css.stepTitle}>
          <FormattedMessage id="DealSection.yourSide" />
        </p>
        {mySent ? (
          <SentStatus sent={mySent} labelId="DealSection.yourSideStatus" otherName={otherName} />
        ) : (
          <>
            <p className={css.note}>
              <FormattedMessage id="DealSection.markSentInfo" values={{ otherName }} />
            </p>
            <label className={css.field} htmlFor={trackingId}>
              <FormattedMessage id="DealSection.trackingLabel" />
              <input
                id={trackingId}
                type="text"
                value={tracking}
                maxLength={TRACKING_MAX_LENGTH}
                onChange={e => setTracking(e.target.value)}
                disabled={!!actionInProgress}
              />
            </label>
            <div className={css.buttons}>
              <SecondaryButton
                type="button"
                onClick={() => run(markDealSentThunk({ transactionId, tracking }))}
                inProgress={actionInProgress === 'markSent'}
                disabled={!!actionInProgress}
              >
                <FormattedMessage id="DealSection.markSent" />
              </SecondaryButton>
            </div>
          </>
        )}
      </div>

      <div className={css.step}>
        <p className={css.stepTitle}>
          <FormattedMessage id="DealSection.theirSide" values={{ otherName }} />
        </p>
        <SentStatus sent={theirSent} labelId="DealSection.theirSideStatus" otherName={otherName} />
      </div>

      <div className={css.step}>
        <p className={css.stepTitle}>
          <FormattedMessage id="DealSection.confirmTitle" />
        </p>
        {iConfirmed ? (
          <p className={css.note}>
            <FormattedMessage id="DealSection.youConfirmed" values={{ otherName }} />
          </p>
        ) : (
          <>
            <p className={css.note}>
              <FormattedMessage
                id={theyConfirmed ? 'DealSection.theyConfirmed' : 'DealSection.confirmInfo'}
                values={{ otherName }}
              />
            </p>
            <div className={css.buttons}>
              <PrimaryButton
                type="button"
                onClick={() =>
                  run(
                    transitionDealThunk({
                      transactionId,
                      transition: confirmTransition(dealState, role),
                    })
                  )
                }
                inProgress={actionInProgress === 'transition'}
                disabled={!!actionInProgress}
              >
                <FormattedMessage id="DealSection.confirm" />
              </PrimaryButton>
            </div>
          </>
        )}
      </div>

      {canCancel ? (
        <div className={css.step}>
          {cancelRequestedBy === role ? (
            <>
              <p className={css.note}>
                <FormattedMessage id="DealSection.cancelRequestedByYou" values={{ otherName }} />
              </p>
              <InlineTextButton
                type="button"
                className={css.declineButton}
                onClick={() => run(keepDealThunk({ transactionId }))}
                disabled={!!actionInProgress}
              >
                <FormattedMessage id="DealSection.keepDeal" />
              </InlineTextButton>
            </>
          ) : cancelRequestedBy === otherRole(role) ? (
            <>
              <p className={css.note}>
                <FormattedMessage id="DealSection.cancelRequestedByThem" values={{ otherName }} />
              </p>
              <div className={css.buttons}>
                <SecondaryButton
                  type="button"
                  onClick={() => run(cancelDealThunk({ transactionId }))}
                  inProgress={actionInProgress === 'cancel'}
                  disabled={!!actionInProgress}
                >
                  <FormattedMessage id="DealSection.agreeCancel" />
                </SecondaryButton>
              </div>
            </>
          ) : (
            <InlineTextButton
              type="button"
              className={css.declineButton}
              onClick={() => run(cancelDealThunk({ transactionId }))}
              disabled={!!actionInProgress}
            >
              <FormattedMessage id="DealSection.askCancel" />
            </InlineTextButton>
          )}
        </div>
      ) : null}

      {isReporting ? (
        <div className={css.step}>
          <label className={css.field} htmlFor={reasonId}>
            <FormattedMessage id="DealSection.problemLabel" />
            <textarea
              id={reasonId}
              className={css.reason}
              value={reason}
              maxLength={REASON_MAX_LENGTH}
              rows={3}
              onChange={e => setReason(e.target.value)}
              disabled={!!actionInProgress}
            />
          </label>
          <p className={css.note}>
            <FormattedMessage id="DealSection.problemInfo" />
          </p>
          <div className={css.buttons}>
            <SecondaryButton
              type="button"
              onClick={() =>
                run(reportDealProblemThunk({ transactionId, reason })).then(() =>
                  setIsReporting(false)
                )
              }
              inProgress={actionInProgress === 'reportProblem'}
              disabled={!!actionInProgress || !reason.trim()}
            >
              <FormattedMessage id="DealSection.sendProblem" />
            </SecondaryButton>
            <InlineTextButton type="button" onClick={() => setIsReporting(false)}>
              <FormattedMessage id="DealSection.cancelForm" />
            </InlineTextButton>
          </div>
        </div>
      ) : (
        <InlineTextButton
          type="button"
          className={css.declineButton}
          onClick={() => {
            dispatch(clearDealActionError());
            setIsReporting(true);
          }}
          disabled={!!actionInProgress}
        >
          <FormattedMessage id="DealSection.reportProblem" />
        </InlineTextButton>
      )}
      <ActionError error={actionError} />
    </div>
  );
};

/**
 * A deal on the deal page: its terms, the offers and replies, and once agreed, the exchange and
 * the confirmations. Auction wins show from the moment the auction ends. Vouches use the page's
 * action buttons once both members confirmed.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.transaction the deal, with listing, customer and provider
 * @param {'customer'|'provider'} props.transactionRole
 * @returns {JSX.Element|null}
 */
const DealSection = props => {
  const { transaction, transactionRole: role } = props;
  const dispatch = useDispatch();
  const transactionId = transaction.id.uuid;
  const lastTransition = transaction.attributes.lastTransition;
  const terms = termsOf(transaction);
  const dealState = getDealState(transaction);
  const isAuction = isAuctionTransaction(transaction);
  const cardIds =
    useSelector(state => state.deals.cardIdsByTransactionId[transactionId]) || NO_CARDS;
  const cards = useMarketplaceEntities('listing', cardIds.map(id => ({ uuid: id })));
  const cardsById = new Map(cards.map(c => [c.id.uuid, c]));
  // The deal's own card is on the transaction already
  if (transaction.listing?.id && !cardsById.has(transaction.listing.id.uuid)) {
    cardsById.set(transaction.listing.id.uuid, transaction.listing);
  }

  // The last action's error is shared by every deal: clear one left from another deal
  useEffect(() => {
    dispatch(clearDealActionError());
  }, [dispatch, transactionId]);

  // The cards are loaded again when the deal moves on, e.g. new terms
  useEffect(() => {
    dispatch(fetchDealCardsThunk(transaction));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, transactionId, lastTransition]);

  // A bid that didn't win (or not yet) has nothing to show here
  if (
    isAuction &&
    !EXCHANGE_STATES.concat(COMPLETED_STATES, ['disputed', 'cancelled']).includes(dealState)
  ) {
    return null;
  }

  const otherParty = role === PROVIDER ? transaction.customer : transaction.provider;
  const otherName = otherParty?.attributes?.profile?.displayName || '';
  const metadata = transaction.attributes.metadata || {};

  return (
    <section className={classNames(css.root)}>
      {terms && dealState !== 'inquiry' ? (
        <Terms
          terms={terms}
          role={role}
          cardsById={cardsById}
          otherName={otherName}
          isAuction={isAuction}
        />
      ) : null}

      {NEGOTIATION_STATES.includes(dealState) ? (
        <Negotiation
          transaction={transaction}
          role={role}
          dealState={dealState}
          terms={terms}
          otherName={otherName}
        />
      ) : null}

      {ENDED_STATES.includes(dealState) ? (
        <p className={css.note}>
          <FormattedMessage id={`DealSection.ended.${dealState}`} values={{ otherName }} />
        </p>
      ) : null}

      {EXCHANGE_STATES.includes(dealState) ? (
        <Exchange
          transaction={transaction}
          role={role}
          dealState={dealState}
          otherName={otherName}
        />
      ) : null}

      {dealState === 'disputed' ? (
        <p className={css.note}>
          <FormattedMessage
            id="DealSection.disputed"
            values={{ reporter: metadata.problem?.by === role ? 'you' : 'them', otherName }}
          />
        </p>
      ) : null}

      {dealState === 'cancelled' ? (
        <p className={css.note}>
          <FormattedMessage id="DealSection.cancelled" values={{ otherName }} />
        </p>
      ) : null}

      {COMPLETED_STATES.includes(dealState) ? (
        <p className={css.note}>
          <FormattedMessage id="DealSection.completed" values={{ otherName }} />
        </p>
      ) : null}
    </section>
  );
};

export default DealSection;
