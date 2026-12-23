/**
 * Whether a value can be a record id at all. Prisma throws on anything else,
 * so a mistyped link would show a server error instead of "not found": check
 * an id that came from a URL before querying with it.
 */
export function isObjectId(value: string): boolean {
  return /^[0-9a-f]{24}$/i.test(value);
}
