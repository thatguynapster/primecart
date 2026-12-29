import Link from "next/link";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/ssr";
import { UserButton } from "@clerk/nextjs";
import Form from "next/form";

import { btnPrimary } from "@/components/dashboard/nocturne/ui";
import { ShopLink } from "@/components/dashboard/nocturne/shop-link";

/**
 * Sticky top bar: section title and subtitle on the left, tools on the right.
 *
 * Clerk's UserButton replaces the prototype's initials circle — it carries the
 * real session and the sign-out menu, which a static avatar would not.
 *
 * The height is fixed because sticky table headers (`stickyTh` in ui.tsx) stop
 * right under it.
 *
 * `shopUrl`/`shopLabel` are required (not optional) — every page that renders
 * TopBar has a completed storefront by the time it gets here (the dashboard
 * layout redirects anyone without one to onboarding first), so there is never
 * a real case with nothing to link.
 */
export function TopBar({
  title,
  subtitle,
  shopUrl,
  shopLabel,
}: {
  title: string;
  subtitle: string;
  shopUrl: string;
  shopLabel: string;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-16 flex-none items-center gap-3 border-b border-nk-neutral-800 bg-nk-bg/90 px-4 sm:px-6 backdrop-blur-md">
      <div className="min-w-0">
        <div className="truncate text-lg leading-tight font-medium tracking-tight">
          {title}
        </div>
        <div className="truncate text-xs text-nk-neutral-500">
          {subtitle}
        </div>
      </div>

      <div className="flex-1" />

      <Form
        action="/dashboard/products"
        className="hidden w-75 items-center gap-2 rounded-md border border-nk-neutral-800 bg-nk-surface px-3 py-1.5 lg:flex"
      >
        <MagnifyingGlass size={14} className="flex-none opacity-50" />
        <input
          name="q"
          type="search"
          placeholder="Search products"
          aria-label="Search products"
          className="w-full border-0 bg-transparent text-xs text-nk-text outline-none placeholder:text-nk-neutral-600"
        />
      </Form>

      <ShopLink shopUrl={shopUrl} label={shopLabel} />

      <Link href="/dashboard/orders/new" className={btnPrimary("flex-none")}>
        New order
      </Link>

      <div className="ml-1 flex flex-none items-center">
        <UserButton
          appearance={{
            elements: {
              avatarBox: "size-7.5 ring-1 ring-nk-neutral-700",
            },
          }}
        />
      </div>
    </header>
  );
}
