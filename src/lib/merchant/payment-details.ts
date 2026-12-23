/** How buyers pay the shop directly, shown on unpaid invoices. Plain text. */
export const MAX_PAYMENT_DETAILS = 300;

/** Same line-break handling as `cleanReturnsPolicy`, for the same reason. */
export function cleanPaymentDetails(
  input: unknown
): { ok: true; details: string | null } | { ok: false; error: string } {
  const details = (typeof input === "string" ? input : "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (details.length > MAX_PAYMENT_DETAILS) {
    return { ok: false, error: `Use at most ${MAX_PAYMENT_DETAILS} characters.` };
  }
  return { ok: true, details: details || null };
}
