import { Faq } from "@/components/site/faq";
import { HashScroll } from "@/components/site/hash-scroll";
import { ClosingCta, FEATURES, Features, Hero, Pricing } from "@/components/site/sections";
import { ShopPreview } from "@/components/site/shop-preview";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { FloatingWhatsApp } from "@/components/site/whatsapp-chat";
import { sitePagePreview } from "@/lib/site-preview";

export const metadata = sitePagePreview(
  "/sell-online",
  "Sell online with one shop link — PrimeCart",
  "One link for your whole shop. Built for Instagram, TikTok and WhatsApp sellers in Ghana. GHS 89 a month, 14 days free."
);

/**
 * The same offer as the home page, for people who sell from their phones on
 * Instagram and TikTok: the shop link first, then orders, then stock. No page
 * analytics here: the Privacy Policy says they run on the home page only.
 */
export default function SellOnlinePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F5F4] pb-24 text-neutral-900 sm:pb-0">
      <HashScroll />
      <SiteHeader />
      <main className="flex-1">
        <Hero
          title="One link for your whole shop."
          intro="Put it in your bio, your status or a DM. Buyers see your prices and what’s in stock, and their orders come to you in one list instead of getting lost in your DMs."
          preview={<ShopPreview />}
        />
        <Features
          features={[FEATURES.storefront, FEATURES.orders, FEATURES.inventory, FEATURES.reports]}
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
