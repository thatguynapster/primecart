import { WhatsappLogo } from "@phosphor-icons/react/dist/ssr";

import { BUSINESS } from "@/lib/legal";
import { waMeLink } from "@/lib/phone";

/**
 * "Chat with us on WhatsApp" on the marketing site. Opens a chat with
 * PrimeCart's number (the one on the legal pages), with the first message
 * already typed. No JavaScript: plain links.
 */
export const SALES_CHAT_URL = waMeLink(
  BUSINESS.phone,
  "Hi, I'd like to know more about PrimeCart"
);

/** The hero's second button. */
export function WhatsAppButton({ className = "" }: { className?: string }) {
  return (
    <a
      href={SALES_CHAT_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center justify-center gap-2 rounded-full border border-neutral-300 bg-white/60 px-6 py-3 text-sm font-medium text-neutral-800 transition-colors hover:border-neutral-400 hover:bg-white ${className}`}
    >
      <WhatsappLogo aria-hidden="true" weight="fill" className="size-[18px] text-[#25D366]" />
      Chat with us on WhatsApp
    </a>
  );
}

/**
 * Bottom-right on phones only. A darker green than WhatsApp's, so the white
 * logo stands out (3:1). The page leaves room below its last line
 * (see `pb-24` on the landing page) so it never covers the footer.
 */
export function FloatingWhatsApp() {
  return (
    <a
      href={SALES_CHAT_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with us on WhatsApp"
      className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 grid size-14 place-items-center rounded-full bg-[#1B9E4B] text-white shadow-[0_8px_24px_-6px_rgb(0_0_0/0.35)] sm:hidden"
    >
      <WhatsappLogo aria-hidden="true" weight="fill" className="size-7" />
    </a>
  );
}
