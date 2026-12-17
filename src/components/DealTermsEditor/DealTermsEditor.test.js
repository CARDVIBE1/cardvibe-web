import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, screen } from '@testing-library/react';

import { renderWithProviders as render } from '../../util/testHelpers';
import { createListing } from '../../util/testData';
import { types as sdkTypes } from '../../util/sdkLoader';

import DealTermsEditor from './DealTermsEditor';

const { Money } = sdkTypes;

const listing = (id, title, price = new Money(2000, 'AUD')) =>
  createListing(id, { title, price, publicData: { listingType: 'sale' } });

const mainCard = listing('main', 'Main card');
const myCard = listing('mine', 'My card');
const theirOtherCard = listing('theirs', 'Their other card');

const renderEditor = props => {
  const onSubmit = jest.fn();
  render(
    <DealTermsEditor
      formId="test"
      mainListing={mainCard}
      mainAvailable={3}
      role="customer"
      kinds={['buy', 'offer', 'swap']}
      ownCards={[{ listing: myCard, available: 1 }]}
      otherCards={[{ listing: theirOtherCard, available: 2 }]}
      otherName="Sam"
      onSubmit={onSubmit}
      submitTextId="DealPanel.send"
      {...props}
    />
  );
  return onSubmit;
};

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'DealPanel.send' }));

describe('DealTermsEditor', () => {
  it('buys copies of the card at the listed price', () => {
    const onSubmit = renderEditor({ initialKind: 'buy' });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } });
    submit();
    expect(onSubmit).toHaveBeenCalledWith({
      terms: {
        providerItems: [{ listingId: 'main', quantity: 2 }],
        customerItems: [],
        cash: { amount: 4000, from: 'customer' },
      },
      message: '',
    });
  });

  it('offers an amount, and needs one', () => {
    const onSubmit = renderEditor({ initialKind: 'offer' });
    expect(screen.getByRole('button', { name: 'DealPanel.send' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('DealTermsEditor.offerAmountLabel'), {
      target: { value: '15.50' },
    });
    submit();
    expect(onSubmit.mock.calls[0][0].terms).toEqual({
      providerItems: [{ listingId: 'main', quantity: 1 }],
      customerItems: [],
      cash: { amount: 1550, from: 'customer' },
    });
  });

  it('swaps cards both ways, with cash from the other member', () => {
    const onSubmit = renderEditor({ initialKind: 'swap' });
    // The member must give a card
    expect(screen.getByRole('button', { name: 'DealPanel.send' })).toBeDisabled();
    fireEvent.click(screen.getByLabelText('My card'));
    fireEvent.click(screen.getByLabelText('Their other card'));
    fireEvent.click(screen.getByLabelText('DealTermsEditor.cashBy.theirs'));
    fireEvent.change(screen.getByLabelText('DealTermsEditor.cashAmountLabel'), {
      target: { value: '10' },
    });
    submit();
    expect(onSubmit.mock.calls[0][0].terms).toEqual({
      providerItems: [{ listingId: 'main', quantity: 1 }, { listingId: 'theirs', quantity: 1 }],
      customerItems: [{ listingId: 'mine', quantity: 1 }],
      cash: { amount: 1000, from: 'provider' },
    });
  });

  it('keeps the main card in a reply from its owner', () => {
    const onSubmit = renderEditor({
      role: 'provider',
      kinds: ['offer', 'swap'],
      initialTerms: {
        providerItems: [{ listingId: 'main', quantity: 1 }],
        customerItems: [{ listingId: 'theirs', quantity: 1 }],
        cash: null,
      },
      ownCards: [],
      otherCards: [{ listing: theirOtherCard, available: 2 }],
    });
    // The owner's main card can't be taken out
    expect(screen.getByLabelText('Main card')).toBeDisabled();
    fireEvent.click(screen.getByLabelText('DealTermsEditor.cashBy.mine'));
    fireEvent.change(screen.getByLabelText('DealTermsEditor.cashAmountLabel'), {
      target: { value: '5' },
    });
    submit();
    expect(onSubmit.mock.calls[0][0].terms).toEqual({
      providerItems: [{ listingId: 'main', quantity: 1 }],
      customerItems: [{ listingId: 'theirs', quantity: 1 }],
      cash: { amount: 500, from: 'provider' },
    });
  });
});
