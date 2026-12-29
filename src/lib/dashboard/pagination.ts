/** Rows on a page, in every dashboard table. */
export const PAGE_SIZE = 25;

/** Products are cards, up to three across, so a full page fills its last row. */
export const PRODUCTS_PAGE_SIZE = 24;

export type PageInfo = {
  page: number;
  totalPages: number;
  total: number;
  /** Rows to skip. */
  skip: number;
};

/**
 * The page to show for a `?page=` value. Anything that isn't a page falls back
 * to the first, and a page past the end (rows were removed, or an old link)
 * to the last, so a table with rows never comes up empty.
 */
export function pageInfo(requested: unknown, total: number, size = PAGE_SIZE): PageInfo {
  const totalPages = Math.max(1, Math.ceil(total / size));
  const wanted = typeof requested === "string" && /^\d+$/.test(requested) ? Number(requested) : 1;
  const page = Math.min(Math.max(1, wanted), totalPages);
  return { page, totalPages, total, skip: (page - 1) * size };
}

/** A list's address for one page. Page 1 has no `page`, so it has one address. */
export function pageHref(path: string, page: number, params: Record<string, string> = {}): string {
  const query = new URLSearchParams(params);
  if (page > 1) query.set("page", String(page));
  return query.size > 0 ? `${path}?${query}` : path;
}
