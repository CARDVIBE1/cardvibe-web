import React from 'react';
import { FormattedMessage } from '../../util/reactIntl';
import { Heading, VouchSummary } from '../../components';

import css from './ListingPage.module.css';

/**
 * CardVibe: the seller's vouches in place of the listing's reviews. Vouches are +1 / -1 with no
 * text, given after a sale, auction or trade, so the counts come from the seller's profile.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.author The listing's author (user entity)
 * @returns {JSX.Element|null}
 */
const SectionReviews = props => {
  const { author } = props;
  if (!author) {
    return null;
  }
  return (
    <section className={css.sectionReviews}>
      <Heading as="h2" rootClassName={css.sectionHeadingWithExtraMargin}>
        <FormattedMessage id="ListingPage.vouchesTitle" />
      </Heading>
      <VouchSummary metadata={author.attributes?.profile?.metadata} />
    </section>
  );
};

export default SectionReviews;
