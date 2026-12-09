export function isPaymentCollectionEnabled(value = process.env.PAYMENTS_ENABLED): boolean {
  return value?.trim().toLowerCase() === 'true';
}
