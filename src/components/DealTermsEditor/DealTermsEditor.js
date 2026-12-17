import React, { useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { CUSTOMER, PROVIDER, otherRole, MAX_ITEMS_PER_SIDE } from '../../util/deals';

import { PrimaryButton, InlineTextButton } from '../Button/Button';
import DealCardPicker from '../DealCardPicker/DealCardPicker';

import css from './DealTermsEditor.module.css';

const { Money } = sdkTypes;

export const KIND_BUY = 'buy';
export const KIND_OFFER = 'offer';
export const KIND_SWAP = 'swap';

const MESSAGE_MAX_LENGTH = 2000;
// A$1,000,000: a guard against typos (server/services/deals/terms.js)
const MAX_CASH_SUBUNITS = 100000000;

// '12.50' => 1250, or null
const toSubunits = value => {
  const number = Number(`${value}`.replace(/[^0-9.]/g, ''));
  if (!value || Number.isNaN(number)) {
    return null;
  }
  const subunits = Math.round(number * 100);
  return subunits >= 1 && subunits <= MAX_CASH_SUBUNITS ? subunits : null;
};
const toInputValue = subunits => (subunits ? `${(subunits / 100).toFixed(2)}` : '');

const toSelected = items =>
  Object.fromEntries((items || []).map(({ listingId, quantity }) => [listingId, quantity]));
const toItems = selected =>
  Object.entries(selected)
    .filter(([, quantity]) => quantity > 0)
    .map(([listingId, quantity]) => ({ listingId, quantity }));

// The kind of existing terms, for an editor opened on them
const kindOf = terms =>
  (terms?.customerItems || []).length > 0 || (terms?.providerItems || []).length > 1
    ? KIND_SWAP
    : KIND_OFFER;

const initialState = ({ initialTerms, initialKind, mainId, role }) => {
  const kind = initialKind || kindOf(initialTerms);
  const providerSelected = toSelected(initialTerms?.providerItems);
  if (!providerSelected[mainId]) {
    providerSelected[mainId] = 1;
  }
  const cash = initialTerms?.cash;
  return {
    kind,
    providerSelected,
    customerSelected: toSelected(initialTerms?.customerItems),
    amount: toInputValue(cash?.amount),
    // Who adds the cash difference in a swap: 'none', 'mine' or 'theirs'
    cashBy: !cash ? 'none' : cash.from === role ? 'mine' : 'theirs',
  };
};

/**
 * The terms of a deal on one card, as the member editing them sees them: buy at the listed
 * price, offer an amount, or swap cards (both ways, any number of copies) with an optional cash
 * difference either way. No money moves through CardVibe: cash is settled between members.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className]
 * @param {string} props.formId
 * @param {Object} props.mainListing the card the deal is on (the provider's), with price
 * @param {number} props.mainAvailable copies of the main card available
 * @param {'customer'|'provider'} props.role who is editing
 * @param {Array<string>} props.kinds kinds to offer, e.g. ['buy', 'offer', 'swap']
 * @param {string} [props.initialKind]
 * @param {Object} [props.initialTerms] terms to start from (a reply to them)
 * @param {Array<Object>} [props.ownCards] [{ listing, available }] the editor's trade cards
 * @param {Array<Object>} [props.otherCards] [{ listing, available }] the other member's trade cards
 * @param {boolean} [props.loadingCards]
 * @param {string} props.otherName
 * @param {Function} props.onSubmit ({ terms, message }) => void
 * @param {string} props.submitTextId
 * @param {boolean} [props.inProgress]
 * @param {Function} [props.onCancel]
 * @param {React.ReactNode} [props.error]
 * @param {React.ReactNode} [props.emptyOwnCards] shown when the editor has no trade cards
 * @returns {JSX.Element}
 */
const DealTermsEditor = props => {
  const intl = useIntl();
  const {
    className,
    formId,
    mainListing,
    mainAvailable,
    role,
    kinds,
    initialKind,
    initialTerms,
    ownCards = [],
    otherCards = [],
    loadingCards = false,
    otherName,
    onSubmit,
    submitTextId,
    inProgress = false,
    onCancel,
    error,
    emptyOwnCards,
  } = props;
  const mainId = mainListing.id.uuid;
  const price = mainListing.attributes.price;
  const currency = price?.currency;
  const [state, setState] = useState(() => {
    // The kind asked for, else the kind of the terms replied to, else the first one offered
    const termsKind = initialTerms ? kindOf(initialTerms) : null;
    const kind = kinds.includes(initialKind)
      ? initialKind
      : kinds.includes(termsKind)
      ? termsKind
      : kinds[0];
    return initialState({ initialTerms, initialKind: kind, mainId, role });
  });
  const [message, setMessage] = useState('');
  const { kind, providerSelected, customerSelected, amount, cashBy } = state;
  const update = changes => setState(prev => ({ ...prev, ...changes }));

  const mainQuantity = providerSelected[mainId] || 1;
  const isSwap = kind === KIND_SWAP;
  const ownSelected = role === CUSTOMER ? customerSelected : providerSelected;
  const otherSelected = role === CUSTOMER ? providerSelected : customerSelected;
  const ownKey = role === CUSTOMER ? 'customerSelected' : 'providerSelected';
  const otherKey = role === CUSTOMER ? 'providerSelected' : 'customerSelected';

  const amountSubunits =
    kind === KIND_BUY ? (price ? price.amount * mainQuantity : null) : toSubunits(amount);
  const swapCash =
    isSwap && cashBy !== 'none' && toSubunits(amount)
      ? { amount: toSubunits(amount), from: cashBy === 'mine' ? role : otherRole(role) }
      : null;

  const terms = isSwap
    ? {
        providerItems: toItems(providerSelected),
        customerItems: toItems(customerSelected),
        cash: swapCash,
      }
    : {
        providerItems: [{ listingId: mainId, quantity: mainQuantity }],
        customerItems: [],
        cash: amountSubunits ? { amount: amountSubunits, from: CUSTOMER } : null,
      };

  const tooManyCards =
    terms.providerItems.length > MAX_ITEMS_PER_SIDE ||
    terms.customerItems.length > MAX_ITEMS_PER_SIDE;
  const isValid = isSwap
    ? terms.customerItems.length > 0 && !tooManyCards && (cashBy === 'none' || !!swapCash)
    : !!terms.cash;

  const formatAmount = subunits => formatMoney(intl, new Money(subunits, currency));
  const amountId = `${formId}-amount`;
  const messageId = `${formId}-message`;

  const quantityField =
    mainAvailable > 1 && !isSwap ? (
      <label className={css.field}>
        <FormattedMessage id="DealTermsEditor.quantityLabel" />
        <select
          className={css.select}
          value={mainQuantity}
          disabled={inProgress}
          onChange={e =>
            update({ providerSelected: { ...providerSelected, [mainId]: Number(e.target.value) } })
          }
        >
          {Array.from({ length: Math.min(mainAvailable, 99) }, (_, i) => i + 1).map(n => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    ) : null;

  // The main card is the provider's: on the provider's own side when they edit
  const mainEntry = { listing: mainListing, available: mainAvailable };
  const ownList = role === PROVIDER ? [mainEntry, ...ownCards] : ownCards;
  const otherList = role === CUSTOMER ? [mainEntry, ...otherCards] : otherCards;

  return (
    <div className={classNames(css.root, className)}>
      {kinds.length > 1 ? (
        <div className={css.kinds} role="radiogroup">
          {kinds.map(k => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              className={classNames(css.kind, { [css.kindSelected]: kind === k })}
              onClick={() => update({ kind: k })}
              disabled={inProgress}
            >
              <FormattedMessage id={`DealTermsEditor.kind.${k}`} />
            </button>
          ))}
        </div>
      ) : null}

      {kind === KIND_BUY ? (
        <>
          {quantityField}
          <p className={css.summary}>
            <FormattedMessage
              id="DealTermsEditor.buySummary"
              values={{ amount: amountSubunits ? formatAmount(amountSubunits) : '', otherName }}
            />
          </p>
        </>
      ) : null}

      {kind === KIND_OFFER ? (
        <>
          {quantityField}
          <label className={css.field} htmlFor={amountId}>
            <FormattedMessage id="DealTermsEditor.offerAmountLabel" values={{ role }} />
          </label>
          <input
            id={amountId}
            className={css.amount}
            type="text"
            inputMode="decimal"
            value={amount}
            placeholder={price ? toInputValue(price.amount * mainQuantity) : ''}
            disabled={inProgress}
            onChange={e => update({ amount: e.target.value })}
          />
          <p className={css.note}>
            <FormattedMessage id="DealTermsEditor.offerNote" values={{ otherName, role }} />
          </p>
        </>
      ) : null}

      {isSwap ? (
        <>
          <p className={css.sideTitle}>
            <FormattedMessage id="DealTermsEditor.youGive" />
          </p>
          {loadingCards && ownList.length === 0 ? (
            <p className={css.note}>
              <FormattedMessage id="DealTermsEditor.loadingCards" />
            </p>
          ) : ownList.length === 0 ? (
            <p className={css.note}>{emptyOwnCards}</p>
          ) : (
            <DealCardPicker
              name={`${formId}-own`}
              cards={ownList}
              selected={ownSelected}
              fixedIds={role === PROVIDER ? [mainId] : []}
              onChange={next => update({ [ownKey]: next })}
              disabled={inProgress}
            />
          )}
          <p className={css.sideTitle}>
            <FormattedMessage id="DealTermsEditor.youGet" values={{ otherName }} />
          </p>
          <DealCardPicker
            name={`${formId}-other`}
            cards={otherList}
            selected={otherSelected}
            fixedIds={role === CUSTOMER ? [mainId] : []}
            onChange={next => update({ [otherKey]: next })}
            disabled={inProgress}
          />
          <fieldset className={css.cashBy}>
            <legend className={css.sideTitle}>
              <FormattedMessage id="DealTermsEditor.cashDifference" />
            </legend>
            {['none', 'mine', 'theirs'].map(value => (
              <label key={value} className={css.option}>
                <input
                  type="radio"
                  name={`${formId}-cashBy`}
                  value={value}
                  checked={cashBy === value}
                  disabled={inProgress}
                  onChange={() => update({ cashBy: value })}
                />
                <FormattedMessage id={`DealTermsEditor.cashBy.${value}`} values={{ otherName }} />
              </label>
            ))}
          </fieldset>
          {cashBy !== 'none' ? (
            <>
              <label className={css.field} htmlFor={amountId}>
                <FormattedMessage id="DealTermsEditor.cashAmountLabel" />
              </label>
              <input
                id={amountId}
                className={css.amount}
                type="text"
                inputMode="decimal"
                value={amount}
                disabled={inProgress}
                onChange={e => update({ amount: e.target.value })}
              />
            </>
          ) : null}
          {tooManyCards ? (
            <p className={css.error}>
              <FormattedMessage
                id="DealTermsEditor.tooManyCards"
                values={{ max: MAX_ITEMS_PER_SIDE }}
              />
            </p>
          ) : null}
        </>
      ) : null}

      <label className={css.field} htmlFor={messageId}>
        <FormattedMessage id="DealTermsEditor.messageLabel" />
      </label>
      <textarea
        id={messageId}
        className={css.message}
        value={message}
        maxLength={MESSAGE_MAX_LENGTH}
        rows={3}
        placeholder={intl.formatMessage(
          { id: 'DealTermsEditor.messagePlaceholder' },
          { otherName }
        )}
        disabled={inProgress}
        onChange={e => setMessage(e.target.value)}
      />

      {error}

      <div className={css.buttons}>
        <PrimaryButton
          type="button"
          onClick={() => onSubmit({ terms, message })}
          disabled={!isValid}
          inProgress={inProgress}
        >
          <FormattedMessage id={submitTextId} />
        </PrimaryButton>
        {onCancel ? (
          <InlineTextButton type="button" onClick={onCancel} disabled={inProgress}>
            <FormattedMessage id="DealTermsEditor.cancel" />
          </InlineTextButton>
        ) : null}
      </div>
      <p className={css.finePrint}>
        <FormattedMessage id="DealTermsEditor.finePrint" />
      </p>
    </div>
  );
};

export default DealTermsEditor;
