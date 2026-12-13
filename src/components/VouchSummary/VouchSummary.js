import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';

import css from './VouchSummary.module.css';

/**
 * A member's vouch counts from their public profile metadata, which the server keeps up to date
 * (server/services/vouches/summary.js): { vouches: { vouches, notVouches } }.
 *
 * @param {Object} [metadata] The user's profile metadata
 * @returns {{ vouches: number, notVouches: number }}
 */
export const getVouchCounts = metadata => {
  const counts = metadata?.vouches || {};
  const toCount = value => (Number.isInteger(value) && value > 0 ? value : 0);
  return { vouches: toCount(counts.vouches), notVouches: toCount(counts.notVouches) };
};

/**
 * CardVibe vouches in place of reviews: "12 Vouches · 100% positive". A vouch is +1, a not vouch
 * -1, given after a sale, auction or trade.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className]
 * @param {Object} [props.metadata] The member's profile metadata (user.attributes.profile.metadata)
 * @returns {JSX.Element}
 */
const VouchSummary = props => {
  const { className, metadata } = props;
  const { vouches, notVouches } = getVouchCounts(metadata);
  const total = vouches + notVouches;

  if (total === 0) {
    return (
      <p className={classNames(css.root, className)}>
        <FormattedMessage id="VouchSummary.none" />
      </p>
    );
  }
  const percent = Math.round((vouches / total) * 100);
  return (
    <p className={classNames(css.root, className)}>
      <span className={css.count}>
        <FormattedMessage id="VouchSummary.vouches" values={{ count: vouches }} />
      </span>
      <span className={css.separator} aria-hidden="true">
        ·
      </span>
      <span className={css.percent}>
        <FormattedMessage id="VouchSummary.positive" values={{ percent }} />
      </span>
      {notVouches > 0 ? (
        <>
          <span className={css.separator} aria-hidden="true">
            ·
          </span>
          <span className={css.notVouches}>
            <FormattedMessage id="VouchSummary.notVouches" values={{ count: notVouches }} />
          </span>
        </>
      ) : null}
    </p>
  );
};

export default VouchSummary;
