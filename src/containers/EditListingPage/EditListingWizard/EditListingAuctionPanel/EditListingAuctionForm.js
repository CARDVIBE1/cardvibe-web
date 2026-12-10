import React from 'react';
import { Form as FinalForm } from 'react-final-form';
import classNames from 'classnames';

// Import configs and util modules
import appSettings from '../../../../config/settings';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import * as validators from '../../../../util/validators';
import { formatMoney } from '../../../../util/currency';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import {
  MAX_AUCTION_DURATION_SECONDS,
  MIN_AUCTION_DURATION_SECONDS,
} from '../../../../util/auction';

// Import shared components
import { Button, Form, FieldCurrencyInput, FieldTextInput } from '../../../../components';

import css from './EditListingAuctionForm.module.css';

const { Money } = sdkTypes;

const pad = number => `${number}`.padStart(2, '0');

/**
 * Unix seconds to the value of a datetime-local input, in the browser's time zone.
 *
 * @param {number} seconds
 * @returns {string} e.g. '2026-12-24T18:30'
 */
export const toDateTimeInputValue = seconds => {
  if (!Number.isInteger(seconds)) {
    return '';
  }
  const date = new Date(seconds * 1000);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
};

/**
 * The value of a datetime-local input (browser's time zone) to unix seconds.
 *
 * @param {string} value
 * @returns {number|null}
 */
export const fromDateTimeInputValue = value => {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(time) ? null : Math.floor(time / 1000);
};

// A new or changed end time is at least an hour away. An unchanged one is kept as it is, so the
// seller can still change other settings of an auction that ends soon.
const validateTimes = (values, intl, { savedEndsAt }) => {
  const startsAt = fromDateTimeInputValue(values.startsAt);
  const endsAt = fromDateTimeInputValue(values.endsAt);
  const isNewEnd = values.endsAt !== savedEndsAt;
  const errors = {};
  if (!startsAt) {
    errors.startsAt = intl.formatMessage({ id: 'EditListingAuctionForm.startsAtRequired' });
  }
  if (!endsAt) {
    errors.endsAt = intl.formatMessage({ id: 'EditListingAuctionForm.endsAtRequired' });
  } else if (isNewEnd && endsAt * 1000 < Date.now() + MIN_AUCTION_DURATION_SECONDS * 1000) {
    errors.endsAt = intl.formatMessage({ id: 'EditListingAuctionForm.endsAtTooSoon' });
  } else if (startsAt && endsAt - startsAt < MIN_AUCTION_DURATION_SECONDS) {
    errors.endsAt = intl.formatMessage({ id: 'EditListingAuctionForm.durationTooShort' });
  } else if (startsAt && endsAt - startsAt > MAX_AUCTION_DURATION_SECONDS) {
    errors.endsAt = intl.formatMessage({ id: 'EditListingAuctionForm.durationTooLong' });
  }
  return errors;
};

/**
 * The seller's auction settings: starting price, start and end time.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.formId]
 * @param {string} [props.className]
 * @param {string} props.marketplaceCurrency
 * @param {number} [props.listingMinimumPriceSubUnits]
 * @param {boolean} [props.isLocked] bids are placed: the settings can't change
 * @param {string} [props.savedEndsAt] the saved end time as an input value
 * @param {boolean} [props.disabled]
 * @param {boolean} [props.ready]
 * @param {Function} props.onSubmit ({ price, startsAt, endsAt }) where times are input values
 * @param {string} props.saveActionMsg
 * @param {boolean} [props.updated]
 * @param {boolean} [props.updateInProgress]
 * @param {Object} [props.fetchErrors]
 * @returns {JSX.Element}
 */
const EditListingAuctionForm = props => {
  const intl = useIntl();
  return (
    <FinalForm
      {...props}
      validate={values =>
        props.isLocked ? {} : validateTimes(values, intl, { savedEndsAt: props.savedEndsAt })
      }
      render={formRenderProps => {
        const {
          formId = 'EditListingAuctionForm',
          className,
          disabled,
          ready,
          handleSubmit,
          marketplaceCurrency,
          listingMinimumPriceSubUnits = 0,
          isLocked,
          invalid,
          pristine,
          saveActionMsg,
          updated,
          updateInProgress = false,
          fetchErrors,
        } = formRenderProps;

        const minPrice = formatMoney(
          intl,
          new Money(listingMinimumPriceSubUnits, marketplaceCurrency)
        );
        const priceValidators = validators.composeValidators(
          validators.required(
            intl.formatMessage({ id: 'EditListingAuctionForm.startingPriceRequired' })
          ),
          validators.moneySubUnitAmountAtLeast(
            intl.formatMessage({ id: 'EditListingAuctionForm.startingPriceTooLow' }, { minPrice }),
            listingMinimumPriceSubUnits
          )
        );

        const { updateListingError, showListingsError } = fetchErrors || {};
        const submitReady = (updated && pristine) || ready;
        const submitDisabled = invalid || disabled || updateInProgress;

        return (
          <Form onSubmit={handleSubmit} className={classNames(css.root, className)}>
            {updateListingError ? (
              <p className={css.error}>
                <FormattedMessage id="EditListingAuctionForm.updateFailed" />
              </p>
            ) : null}
            {showListingsError ? (
              <p className={css.error}>
                <FormattedMessage id="EditListingAuctionForm.showListingFailed" />
              </p>
            ) : null}

            {isLocked ? (
              <p className={css.lockedNote}>
                <FormattedMessage id="EditListingAuctionForm.lockedNote" />
              </p>
            ) : (
              <p className={css.note}>
                <FormattedMessage id="EditListingAuctionForm.rulesNote" />
              </p>
            )}

            <FieldCurrencyInput
              id={`${formId}price`}
              name="price"
              className={css.input}
              label={intl.formatMessage({ id: 'EditListingAuctionForm.startingPriceLabel' })}
              placeholder={intl.formatMessage({
                id: 'EditListingAuctionForm.startingPricePlaceholder',
              })}
              currencyConfig={appSettings.getCurrencyFormatting(marketplaceCurrency)}
              validate={priceValidators}
              disabled={isLocked}
            />

            <FieldTextInput
              id={`${formId}startsAt`}
              name="startsAt"
              type="datetime-local"
              className={css.input}
              label={intl.formatMessage({ id: 'EditListingAuctionForm.startsAtLabel' })}
              disabled={isLocked}
            />

            <FieldTextInput
              id={`${formId}endsAt`}
              name="endsAt"
              type="datetime-local"
              className={css.input}
              label={intl.formatMessage({ id: 'EditListingAuctionForm.endsAtLabel' })}
              disabled={isLocked}
            />

            {isLocked ? null : (
              <Button
                className={css.submitButton}
                type="submit"
                inProgress={updateInProgress}
                disabled={submitDisabled}
                ready={submitReady}
              >
                {saveActionMsg}
              </Button>
            )}
          </Form>
        );
      }}
    />
  );
};

export default EditListingAuctionForm;
