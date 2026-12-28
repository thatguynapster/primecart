import { DashboardPreview } from "@/components/site/dashboard-preview";
import { Faq } from "@/components/site/faq";
import { HashScroll } from "@/components/site/hash-scroll";
import {
  ClosingCta,
  FEATURES,
  Features,
  Hero,
  Pricing,
} from "@/components/site/sections";
import { SiteAnalytics } from "@/components/site/site-analytics";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { FloatingWhatsApp } from "@/components/site/whatsapp-chat";

/**
 * Marketing site — primecart.app root domain.
 *
 * Copy speaks to the shop floor rather than to software buyers: the reader
 * runs a phone-accessory or fashion stall, already sells over WhatsApp, and
 * tracks stock in a notebook. Every claim maps to something in MVP scope.
 */

const PROBLEMS = [
  {
    title: "Stock lives in a notebook",
    body: "You count on Sunday, sell all week, and by Thursday the number means nothing. The only way to know is to count again.",
  },
  {
    title: "Orders arrive in WhatsApp",
    body: "Between chats you lose track of who paid, who is still waiting, and what you promised to hold for someone.",
  },
  {
    title: "Nothing talks to anything",
    body: "A sale in the shop does not change the number a customer sees online. You find out you oversold when they do.",
  },
];

export default function LandingPage() {
  return (
    // pb-24 on phones: room for the floating WhatsApp button below the footer.
    <div className="flex min-h-dvh flex-col bg-[#F5F5F4] pb-24 text-neutral-900 sm:pb-0">
      <HashScroll />
      <SiteHeader />
      <SiteAnalytics />

      <main className="flex-1">
        <Hero
          title="Stop guessing what’s in stock."
          intro="PrimeCart keeps your stock, your orders and your online shop in one place — so a sale on WhatsApp and a sale on your storefront count down the same number."
          preview={<DashboardPreview />}
        />

        {/* ---------------------------------------------------------------- */}
        {/* Problem                                                          */}
        {/* ---------------------------------------------------------------- */}
        <section
          id="why"
          className="scroll-mt-16 border-t border-neutral-200 bg-white"
        >
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
            <div className="max-w-2xl">
              <p className="text-[12.5px] font-medium tracking-[0.14em] text-neutral-400 uppercase">
                Before PrimeCart
              </p>
              <h2 className="font-display mt-4 text-3xl leading-[1.05] font-extrabold tracking-[-0.03em] text-balance text-neutral-900 sm:text-[2.75rem]">
                Your stock lives in three places at once.
              </h2>
            </div>

            <div className="mt-12 grid gap-5 sm:mt-16 md:grid-cols-3">
              {PROBLEMS.map((problem) => (
                <div
                  key={problem.title}
                  className="rounded-2xl border border-neutral-200 bg-[#FAFAF9] p-7 sm:p-8"
                >
                  <h3 className="font-display text-[17px] font-bold tracking-tight text-neutral-900">
                    {problem.title}
                  </h3>
                  <p className="mt-3 text-[14px] leading-relaxed text-neutral-600">
                    {problem.body}
                  </p>
                </div>
              ))}
            </div>

            <p className="mt-12 max-w-2xl text-[15px] leading-relaxed text-neutral-500 sm:mt-16">
              PrimeCart puts all three in one place. You add a product once. It
              sells in the shop, over WhatsApp, or through your storefront link
              — and the count goes down the same way every time.
            </p>
          </div>
        </section>

        <Features
          features={[FEATURES.inventory, FEATURES.orders, FEATURES.storefront, FEATURES.reports]}
        />
        <Pricing />
        <Faq />
        <ClosingCta />
      </main>

      <SiteFooter />
      <FloatingWhatsApp />
    </div>
  );
}
