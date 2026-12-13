import { isOpenToTrade, getTradeState, tradeIdOfReturn, tradeErrorCode } from './trades';

const listing = publicData => ({ attributes: { publicData } });
const trade = (lastTransition, metadata = {}) => ({
  attributes: { processName: 'cardvibe-trade', lastTransition, metadata },
});

describe('isOpenToTrade', () => {
  it('is true only for sale cards the seller opened to trades', () => {
    expect(isOpenToTrade(listing({ listingType: 'sale', open_to_trade: true }))).toBe(true);
    expect(isOpenToTrade(listing({ listingType: 'sale', open_to_trade: false }))).toBe(false);
    expect(isOpenToTrade(listing({ listingType: 'sale' }))).toBe(false);
    expect(isOpenToTrade(listing({ listingType: 'auction', open_to_trade: true }))).toBe(false);
    expect(isOpenToTrade(null)).toBe(false);
  });
});

describe('getTradeState', () => {
  it('follows the trade process graph', () => {
    expect(getTradeState(trade('transition/request-trade'))).toBe('requested');
    expect(getTradeState(trade('transition/update-offer'))).toBe('requested');
    expect(getTradeState(trade('transition/request-changes'))).toBe('changes-requested');
    expect(getTradeState(trade('transition/accept'))).toBe('accepted');
    expect(getTradeState(trade('transition/initiate-return'))).toBe('accepted');
    expect(getTradeState(trade('transition/mark-sent'))).toBe('sent');
    expect(getTradeState(trade('transition/vouch'))).toBe('vouched');
    expect(getTradeState(trade('transition/expire-vouch-period'))).toBe('vouch-expired');
    expect(getTradeState(trade('transition/operator-cancel'))).toBe('cancelled');
    expect(getTradeState(trade('transition/operator-decline'))).toBe('declined');
    expect(getTradeState(trade('transition/withdraw-after-changes-requested'))).toBe('withdrawn');
    expect(getTradeState(trade('transition/expire-request'))).toBe('expired');
    expect(getTradeState(null)).toBe(null);
  });
});

describe('tradeIdOfReturn', () => {
  it("gives the trade's id for its second transaction only", () => {
    expect(tradeIdOfReturn(trade('transition/initiate-return', { tradeTransactionId: 't1' }))).toBe(
      't1'
    );
    expect(tradeIdOfReturn(trade('transition/accept', { returnTransactionId: 't2' }))).toBe(null);
    expect(
      tradeIdOfReturn({
        attributes: { processName: 'default-purchase', metadata: { tradeTransactionId: 't1' } },
      })
    ).toBe(null);
  });
});

describe('tradeErrorCode', () => {
  it('keeps trade error codes and falls back to trade-failed', () => {
    expect(tradeErrorCode({ code: 'trade-own-listing' })).toBe('trade-own-listing');
    expect(tradeErrorCode({ code: 'other' })).toBe('trade-failed');
    expect(tradeErrorCode(undefined)).toBe('trade-failed');
  });
});
