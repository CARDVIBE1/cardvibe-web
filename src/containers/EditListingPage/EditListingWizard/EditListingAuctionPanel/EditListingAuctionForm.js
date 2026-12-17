import React from 'react';
import { Form as FinalForm } from 'react-final-form';
import classNames from 'classnames';

// Import configs and util modules
import appSettings from '../../../../config/settings';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import * as validators from '../../../../util/validators';
import { formatMoney } from '../../../../util/currency';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { AUCTION_DURATIONS_SECONDS, MIN_AUCTION_DURATION_SECONDS } from '../../../../util/auction';

// Import shared components
import {
  Button,
  Form,
  FieldCurrencyInput,
  FieldSelect,
  FieldTextInput,
} from '../../../../components';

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

// The duration select's value that keeps an existing auction's end time as it is
export const KEEP_END = 'keep';

/**
 * The auction's end time for the form's values.
 *
 * @param {Object} values { startsAt, duration }
 * @param {number|null} savedEndsAt unix seconds
 * @returns {number|null} unix seconds
 */
export const endsAtOf = (values, savedEndsAt) => {
  if (values.duration === KEEP_END) {
    return savedEndsAt;
  }
  const startsAt = fromDateTimeInputValue(values.startsAt);
  const duration = Number(values.duration);
  return startsAt && duration ? startsAt + duration : null;
};

// The auction ends at least an hour from now. A kept end time stays as it is, so the seller can
// still change other settings of an auction that ends soon.
const validateTimes = (values, intl, { savedEndsAt }) => {
  const errors = {};
  if (!fromDateTimeInputValue(values.startsAt)) {
    errors.startsAt = intl.formatMessage({ id: 'EditListingAuctionForm.startsAtRequired' });
  }
  const endsAt = endsAtOf(values, savedEndsAt);
  if (
    values.duration !== KEEP_END &&
    endsAt &&
    endsAt * 1000 < Date.now() + MIN_AUCTION_DURATION_SECONDS * 1000
  ) {
    errors.duration = intl.formatMessage({ id: 'EditListingAuctionForm.endsAtTooSoon' });
  }
  return errors;
};

/**
 * The seller's auction settings: starting price, start time and how long it runs (24 hours, 3, 5
 * or 7 days).
 *
 * @component
 * @param {Object} props
 * @param {string} [props.formId]
 * @param {string} [props.className]
 * @param {string} props.marketplaceCurrency
 * @param {number} [props.listingMinimumPriceSubUnits]
 * @param {boolean} [props.isLocked] bids are placed: the settings can't change
 * @param {number} [props.savedEndsAt] the saved end time, unix seconds
 * @param {boolean} [props.disabled]
 * @param {boolean} [props.ready]
 * @param {Function} props.onSubmit ({ price, startsAt, duration }); startsAt is an input value,
 *   duration seconds or KEEP_END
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
          savedEndsAt,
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

            <FieldSelect
              id={`${formId}duration`}
              name="duration"
              className={css.input}
              label={intl.formatMessage({ id: 'EditListingAuctionForm.durationLabel' })}
              disabled={isLocked}
            >
              {AUCTION_DURATIONS_SECONDS.map(seconds => (
                <option key={seconds} value={`${seconds}`}>
                  {intl.formatMessage(
                    { id: 'EditListingAuctionForm.durationOption' },
                    { days: seconds / 86400 }
                  )}
                </option>
              ))}
              {savedEndsAt ? (
                <option value={KEEP_END}>
                  {intl.formatMessage(
                    { id: 'EditListingAuctionForm.durationKeep' },
                    {
                      date: intl.formatDate(new Date(savedEndsAt * 1000), {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                        hour: 'numeric',
                        minute: '2-digit',
                      }),
                    }
                  )}
                </option>
              ) : null}
            </FieldSelect>
            <p className={css.note}>
              <FormattedMessage id="EditListingAuctionForm.softCloseNote" />
            </p>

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
