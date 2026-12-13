import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import VouchSummary, { getVouchCounts } from './VouchSummary';

const { screen } = testingLibrary;

describe('VouchSummary', () => {
  it('shows the vouches and the share that are positive', () => {
    render(<VouchSummary metadata={{ vouches: { vouches: 9, notVouches: 1 } }} />);
    expect(screen.getByText('VouchSummary.vouches')).toBeInTheDocument();
    expect(screen.getByText('VouchSummary.positive')).toBeInTheDocument();
    expect(screen.getByText('VouchSummary.notVouches')).toBeInTheDocument();
  });

  it('says when there are no vouches yet', () => {
    render(<VouchSummary metadata={{}} />);
    expect(screen.getByText('VouchSummary.none')).toBeInTheDocument();
  });

  it('reads only whole, positive counts', () => {
    expect(getVouchCounts({ vouches: { vouches: 3, notVouches: -2 } })).toEqual({
      vouches: 3,
      notVouches: 0,
    });
    expect(getVouchCounts({ vouches: { vouches: '5' } })).toEqual({ vouches: 0, notVouches: 0 });
    expect(getVouchCounts(undefined)).toEqual({ vouches: 0, notVouches: 0 });
  });
});
