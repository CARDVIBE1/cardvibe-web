import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import AspectRatioWrapper from '../AspectRatioWrapper/AspectRatioWrapper';
import ResponsiveImage from '../ResponsiveImage/ResponsiveImage';

import css from './TradeCardPicker.module.css';

/**
 * A list of cards to choose one from, e.g. the member's own cards to offer in a trade.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className]
 * @param {string} props.name Radio group name
 * @param {Array<Object>} props.cards Listing entities with images
 * @param {string} [props.selectedId] Selected listing id (uuid string)
 * @param {Function} props.onSelect listingId => void
 * @param {string} [props.highlightId] A card to mark as asked for (uuid string)
 * @param {boolean} [props.disabled]
 * @returns {JSX.Element}
 */
const TradeCardPicker = props => {
  const { className, name, cards, selectedId, onSelect, highlightId, disabled = false } = props;
  return (
    <ul className={classNames(css.root, className)}>
      {cards.map(card => {
        const id = card.id.uuid;
        const title = card.attributes.title;
        const image = card.images?.[0];
        const isSelected = id === selectedId;
        return (
          <li key={id}>
            <label className={classNames(css.card, { [css.selected]: isSelected })}>
              <input
                className={css.radio}
                type="radio"
                name={name}
                value={id}
                checked={isSelected}
                disabled={disabled}
                onChange={() => onSelect(id)}
              />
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
              {id === highlightId ? (
                <span className={css.highlight}>
                  <FormattedMessage id="TradeCardPicker.askedFor" />
                </span>
              ) : null}
            </label>
          </li>
        );
      })}
    </ul>
  );
};

export default TradeCardPicker;
