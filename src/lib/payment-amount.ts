export type PaidTransaction = {
  /** Pesewas. Paystack can send it as a string. */
  amount?: number | string | null;
  currency?: string | null;
};

/**
 * Whether a successful Paystack payment covers what was asked for.
 *
 * "At least", not "exactly": Paystack has an account setting that makes the
 * customer pay its fee, and `amount` then includes that fee. An exact check
 * would refuse every good payment the moment that setting was switched on.
 *
 * Less than expected is never enough, nor is another currency: 5000 of
 * something else isn't GHS 50. An amount that is missing or unreadable is
 * refused too.
 */
export function paymentCovers(paid: PaidTransaction, expectedPesewas: number): boolean {
  if (paid.currency != null && paid.currency !== "GHS") return false;
  return paid.amount != null && Number(paid.amount) >= expectedPesewas;
}
