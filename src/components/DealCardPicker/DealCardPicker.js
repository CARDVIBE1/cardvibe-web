import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import AspectRatioWrapper from '../AspectRatioWrapper/AspectRatioWrapper';
import ResponsiveImage from '../ResponsiveImage/ResponsiveImage';

import css from './DealCardPicker.module.css';

// At most this many copies can be picked from the list (server/services/deals/terms.js)
const MAX_QUANTITY = 99;

/**
 * A list of cards to pick for a deal, each with how many copies. A fixed card (the card the deal
 * is on) is always picked.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className]
 * @param {string} props.name Input name prefix
 * @param {Array<Object>} props.cards [{ listing, available }] where listing has images
 * @param {Object} props.selected { [listingId]: quantity }
 * @param {Function} props.onChange selected => void
 * @param {Array<string>} [props.fixedIds] cards that stay picked
 * @param {boolean} [props.disabled]
 * @returns {JSX.Element}
 */
const DealCardPicker = props => {
  const intl = useIntl();
  const { className, name, cards, selected, onChange, fixedIds = [], disabled = false } = props;

  const toggle = id => {
    const next = { ...selected };
    if (next[id]) {
      delete next[id];
    } else {
      next[id] = 1;
    }
    onChange(next);
  };
  const setQuantity = (id, quantity) => onChange({ ...selected, [id]: quantity });

  return (
    <ul className={classNames(css.root, className)}>
      {cards.map(({ listing, available }) => {
        const id = listing.id.uuid;
        const title = listing.attributes.title;
        const image = listing.images?.[0];
        const isFixed = fixedIds.includes(id);
        const quantity = selected[id] || 0;
        const isSelected = quantity > 0;
        const maxQuantity = Math.min(available || 1, MAX_QUANTITY);
        const inputId = `${name}-${id}`;
        return (
          <li key={id} className={classNames(css.card, { [css.selected]: isSelected })}>
            <input
              id={inputId}
              className={css.radio}
              type="checkbox"
              checked={isSelected}
              disabled={disabled || isFixed}
              onChange={() => toggle(id)}
            />
            <label htmlFor={inputId} className={css.label}>
              <AspectRatioWrapper className={css.imageWrapper} width={3} height={4}>
                {image ? (
                  <ResponsiveImage
                    rootClassName={css.image}
                    alt={title}
                    image={image}
                    variants={['listing-card', 'listing-card-2x']}
                    sizes="48px"
                  />
                ) : (
                  <div className={css.noImage} />
                )}
              </AspectRatioWrapper>
              <span className={css.title}>{title}</span>
            </label>
            {isSelected && maxQuantity > 1 ? (
              <select
                className={css.quantity}
                value={quantity}
                disabled={disabled}
                aria-label={intl.formatMessage({ id: 'DealCardPicker.quantityLabel' }, { title })}
                onChange={e => setQuantity(id, Number(e.target.value))}
              >
                {Array.from({ length: maxQuantity }, (_, i) => i + 1).map(n => (
                  <option key={n} value={n}>
                    {intl.formatMessage({ id: 'DealCardPicker.quantityOption' }, { count: n })}
                  </option>
                ))}
              </select>
            ) : maxQuantity > 1 ? (
              <span className={css.available}>
                <FormattedMessage id="DealCardPicker.available" values={{ count: maxQuantity }} />
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
};

export default DealCardPicker;
