/**
 * The From header: "Ama's Shop via PrimeCart" with our own verified address.
 * Pure, so it can be unit-tested.
 *
 * `configured` is NOTIFICATIONS_FROM_EMAIL, either a bare address or
 * "Name <address>". `name` can hold anything a merchant typed, so whatever
 * could end the quoted name and change the address is removed.
 */
export function senderAddress(configured: string, name?: string | null): string {
  const match = /^(.*)<([^<>]+)>\s*$/.exec(configured);
  const address = (match ? match[2] : configured).trim();
  const safe = clean(name ?? "") || clean(match?.[1] ?? "") || "PrimeCart";
  return `"${safe}" <${address}>`;
}

function clean(name: string): string {
  return name
    .replace(/["<>\\]/g, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim();
}
