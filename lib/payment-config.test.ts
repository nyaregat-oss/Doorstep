import { describe, expect, it } from 'vitest';
import { isPaymentCollectionEnabled } from './payment-config';

describe('isPaymentCollectionEnabled', () => {
  it('fails closed when unset', () => {
    expect(isPaymentCollectionEnabled()).toBe(false);
  });

  it('only enables an exact case-insensitive true value', () => {
    expect(isPaymentCollectionEnabled('true')).toBe(true);
    expect(isPaymentCollectionEnabled(' TRUE ')).toBe(true);
    expect(isPaymentCollectionEnabled('yes')).toBe(false);
    expect(isPaymentCollectionEnabled('1')).toBe(false);
  });
});
