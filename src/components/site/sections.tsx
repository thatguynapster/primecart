import type { ReactNode } from "react";
import Link from "next/link";

import { SALES_CHAT_URL, WhatsAppButton } from "@/components/site/whatsapp-chat";

/**
 * The sections the home page and /sell-online share. Only the hero's words, the
 * order of the features and what sits between them differ.
 */

export type Feature = { label: string; title: string; body: string };

/** In the home page's order. */
export const FEATURES = {
  inventory: {
    label: "Inventory",
    title: "Every variant counted once",
    body: "Each size and colour keeps its own stock count. Set a low-stock level per variant and get told before you run out, not after.",
  },
  orders: {
    label: "Orders",
    title: "One list, every channel",
    body: "Storefront sales appear on their own. Walk-ins and WhatsApp orders you add in a few taps. Same list, same stock, one status to move.",
  },
  storefront: {
    label: "Storefront",
    title: "A shop link you can send",
    body: "yourshop.primecart.app, built for the phone your customers actually hold. Your name, your logo, your colour. Nothing to design.",
  },
  reports: {
    label: "Reports",
    title: "Numbers you will use",
    body: "What sold today, this week, this month. Which products carry the shop. What your stock is worth right now.",
  },
} satisfies Record<string, Feature>;

export function Hero({
  title,
  intro,
  preview,
}: {
  title: string;
  intro: ReactNode;
  preview: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden">
      {/* 64px rule grid, faded out towards the edges so it reads as
          texture rather than graph paper. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(0_0_0/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(0_0_0/0.05)_1px,transparent_1px)] bg-size-[64px_64px] mask-[radial-gradient(ellipse_75%_55%_at_50%_0%,#000_35%,transparent_100%)]"
      />

      {/* A few filled cells, aligned to the same 64px grid, to give the
          backdrop weight without introducing another element type. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <span className="absolute top-32 left-[6%] hidden size-16 bg-neutral-900/[0.035] lg:block" />
        <span className="absolute top-80 left-[14%] hidden size-16 bg-neutral-900/5 lg:block" />
        <span className="absolute top-48 right-[9%] hidden size-16 bg-neutral-900/4.5 lg:block" />
        <span className="absolute top-96 right-[17%] hidden size-16 bg-neutral-900/3 lg:block" />
      </div>

      <div className="relative mx-auto max-w-6xl px-5 pt-20 sm:px-8 sm:pt-28">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-neutral-300/80 bg-white/70 px-3.5 py-1.5 text-[12.5px] font-medium text-neutral-600">
            <span className="size-1.5 rounded-full bg-neutral-900" />
            14-day free trial — no payment details needed
          </span>

          <h1 className="font-display mt-8 text-[2.5rem] leading-[0.95] font-extrabold tracking-[-0.04em] text-balance text-neutral-900 sm:text-[4rem] lg:text-[4.75rem]">
            {title}
          </h1>

          <p className="mx-auto mt-7 max-w-xl text-[15px] leading-relaxed text-neutral-600 sm:text-[17px]">
            {intro}
          </p>

          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/sign-up"
              className="w-full rounded-full bg-neutral-900 px-6 py-3 text-center text-sm font-medium text-white transition-colors hover:bg-neutral-700 sm:w-auto"
            >
              Start your free trial
            </Link>
            <WhatsAppButton className="w-full sm:w-auto" />
          </div>
          <a
            href="#features"
            className="mt-5 inline-block text-[13.5px] font-medium text-neutral-600 underline decoration-neutral-300 underline-offset-4 hover:text-neutral-900"
          >
            See how it works
          </a>
        </div>

        {/* Cropped at the fold on purpose — there is more product below. */}
        <div className="mx-auto mt-14 max-w-4xl sm:mt-20">
          {preview}
        </div>
      </div>
    </section>
  );
}

export function Features({ features }: { features: Feature[] }) {
  return (
    <section
      id="features"
      className="scroll-mt-16 border-t border-neutral-200 bg-[#F5F5F4]"
    >
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-medium tracking-[0.14em] text-neutral-400 uppercase">
            What you get
          </p>
          <h2 className="font-display mt-4 text-3xl leading-[1.05] font-extrabold tracking-[-0.03em] text-balance text-neutral-900 sm:text-[2.75rem]">
            Four things, done properly.
          </h2>
        </div>

        <div className="mt-12 grid gap-5 sm:mt-16 md:grid-cols-2">
          {features.map((feature) => (
            <div
              key={feature.label}
              className="rounded-2xl border border-neutral-200/80 bg-white p-7 shadow-[0_1px_2px_rgb(0_0_0/0.03)] transition-shadow hover:shadow-[0_8px_30px_-12px_rgb(0_0_0/0.15)] sm:p-9"
            >
              <p className="text-[12px] font-medium tracking-[0.12em] text-neutral-400 uppercase">
                {feature.label}
              </p>
              <h3 className="font-display mt-3 text-xl font-bold tracking-tight text-neutral-900">
                {feature.title}
              </h3>
              <p className="mt-3 text-[14px] leading-relaxed text-neutral-600">
                {feature.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Pricing() {
  return (
    <section
      id="pricing"
      className="scroll-mt-16 border-t border-neutral-200 bg-white"
    >
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-medium tracking-[0.14em] text-neutral-400 uppercase">
            Pricing
          </p>
          <h2 className="font-display mt-4 text-3xl leading-[1.05] font-extrabold tracking-[-0.03em] text-balance text-neutral-900 sm:text-[2.75rem]">
            One price. Everything included.
          </h2>
        </div>

        <div className="mt-12 sm:mt-16">
          <div className="rounded-2xl border border-neutral-900 bg-neutral-900 p-8 text-white sm:p-10">
            <div>
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-5xl font-extrabold tracking-[-0.04em]">
                    GHS 89
                  </span>
                  <span className="text-sm text-neutral-400">/ month</span>
                </div>
                <p className="mt-2 text-[13px] text-neutral-400">
                  Or GHS 267 a quarter, or GHS 890 a year (2 months free).
                </p>
                <p className="mt-3 max-w-sm text-[14px] leading-relaxed text-neutral-300">
                  Start with 14 days free, no payment details needed.
                  After that, pay by MoMo or card for the months you
                  want. Nothing renews on its own, so there&rsquo;s
                  nothing to cancel.
                </p>

                <ul className="mt-7 space-y-3 text-[14px] text-neutral-200">
                  {[
                    "Unlimited products and variants",
                    "Orders from storefront, walk-in and WhatsApp",
                    "Invoices and receipts for every order",
                    "Profit on every sale",
                    "Low-stock alerts",
                    "Sales and stock reports",
                    "Your own storefront link",
                  ].map((item) => (
                    <li key={item} className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 size-1 shrink-0 rounded-full bg-neutral-500"
                      />
                      {item}
                    </li>
                  ))}
                </ul>

                <Link
                  href="/sign-up"
                  className="mt-9 inline-block rounded-full bg-white px-6 py-3 text-center text-sm font-medium text-neutral-900 transition-colors hover:bg-neutral-200"
                >
                  Start your free trial
                </Link>
                <p className="mt-4 text-[13px] text-neutral-400">
                  Questions first?{" "}
                  <a
                    href={SALES_CHAT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-white underline decoration-white/30 underline-offset-4 hover:decoration-white"
                  >
                    Chat with us on WhatsApp
                  </a>
                </p>
              </div>
            </div>
            <p className="mt-8 border-t border-white/10 pt-5 text-[12.5px] leading-relaxed text-neutral-400">
              Want shoppers to pay online by MoMo or card? Switch on online
              checkout whenever you&rsquo;re ready. It&rsquo;s optional:
              PrimeCart keeps 3% of each online payment, and that covers
              the payment charges. When shoppers pay you directly,
              there&rsquo;s no fee.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ClosingCta() {
  return (
    <section className="border-t border-neutral-200 bg-[#F5F5F4]">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-3xl leading-[1.05] font-extrabold tracking-[-0.03em] text-balance text-neutral-900 sm:text-[2.75rem]">
            Count your stock once. Then let it count itself.
          </h2>
          <p className="mx-auto mt-5 max-w-lg text-[15px] leading-relaxed text-neutral-600">
            Set up your shop in an afternoon. Your first 14 days are free,
            with no payment details needed.
          </p>
          <Link
            href="/sign-up"
            className="mt-8 inline-block rounded-full bg-neutral-900 px-7 py-3.5 text-sm font-medium text-white transition-colors hover:bg-neutral-700"
          >
            Start your free trial
          </Link>
        </div>
      </div>
    </section>
  );
}
