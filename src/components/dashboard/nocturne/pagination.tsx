import Link from "next/link";

import { btnSecondary } from "@/components/dashboard/nocturne/ui";
import type { PageInfo } from "@/lib/dashboard/pagination";

/**
 * The bar under a dashboard list: which rows are showing, and the way to the
 * others. The buttons only appear when there is more than one page.
 */
export function Pagination({
  info,
  shown,
  noun,
  hrefFor,
  keepScroll = false,
  className = "border-t border-nk-neutral-800 px-4 py-2.25",
}: {
  info: PageInfo;
  /** Rows on this page. */
  shown: number;
  noun: { one: string; many: string };
  hrefFor: (page: number) => string;
  /** For a table low on its page: stay there instead of jumping to the top. */
  keepScroll?: boolean;
  /** Defaults to the last row of a table's card. */
  className?: string;
}) {
  const { page, totalPages, total, skip } = info;

  const step = (label: string, target: number) =>
    target < 1 || target > totalPages ? (
      <span aria-disabled="true" className={btnSecondary("pointer-events-none opacity-45")}>
        {label}
      </span>
    ) : (
      <Link href={hrefFor(target)} scroll={!keepScroll} className={btnSecondary()}>
        {label}
      </Link>
    );

  return (
    <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-nk-neutral-500 ${className}`}>
      <span>
        {totalPages > 1 ? `Showing ${skip + 1}–${skip + shown} of ${total}` : `Showing ${total}`}{" "}
        {total === 1 ? noun.one : noun.many}
      </span>
      {totalPages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-2.5">
          {step("Previous", page - 1)}
          <span className="whitespace-nowrap">
            Page {page} of {totalPages}
          </span>
          {step("Next", page + 1)}
        </nav>
      )}
    </div>
  );
}
