import type { ReactNode } from "react";
import Link from "next/link";

/**
 * Every answer states what the product does today. The lapse days come from
 * src/lib/billing/status.ts and are also in the Terms, section 5.
 */
const QUESTIONS: { question: string; answer: ReactNode }[] = [
  {
    question: "Can my customers pay with MoMo?",
    answer:
      "Yes. They can send it straight to you, with no fee from us. Or switch on online checkout and they pay by MoMo or card as they order, and PrimeCart keeps 3%.",
  },
  {
    question: "Do I need a website or a laptop?",
    answer:
      "No. Your shop link is your website, and you can run everything from your phone’s browser. There’s no app to install.",
  },
  {
    question: "Can I keep selling on WhatsApp and Instagram?",
    answer:
      "Yes. Share your shop link in your status, bio or chats. If someone orders in a chat instead, add the order yourself and your stock stays right.",
  },
  {
    question: "How do I get my products in, and how long does it take?",
    answer:
      "Add each one from your phone: a photo, a price and how many you have. Start with your best sellers, share your link, and add the rest as you go.",
  },
  {
    question: "When do I get money from online orders?",
    answer:
      "Usually the next working day, sent by Paystack to your bank or MoMo account. When shoppers pay you directly, you have it straight away.",
  },
  {
    question: "What happens to my shop if I stop paying?",
    answer:
      "Your shop keeps taking orders for 7 days, and goes offline after 10. Your products, orders and customers aren’t deleted, so you can pay and carry on where you stopped.",
  },
  {
    question: "Is my customers’ data safe?",
    answer: (
      <>
        Each shop’s data is kept separate and backed up regularly, and we never
        sell it. Our{" "}
        <Link href="/privacy" className="font-medium text-neutral-900 underline underline-offset-4">
          Privacy Policy
        </Link>{" "}
        explains what we keep and why.
      </>
    ),
  },
];

/** Plain <details>, so it opens without JavaScript. */
export function Faq() {
  return (
    <section id="faq" className="scroll-mt-16 border-t border-neutral-200 bg-[#F5F5F4]">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-medium tracking-[0.14em] text-neutral-500 uppercase">
            Questions
          </p>
          <h2 className="font-display mt-4 text-3xl leading-[1.05] font-extrabold tracking-[-0.03em] text-balance text-neutral-900 sm:text-[2.75rem]">
            What sellers ask us.
          </h2>
        </div>

        <div className="mt-10 max-w-3xl divide-y divide-neutral-200 border-y border-neutral-200 sm:mt-14">
          {QUESTIONS.map(({ question, answer }) => (
            <details key={question} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[15px] font-medium text-neutral-900 [&::-webkit-details-marker]:hidden">
                {question}
                <span
                  aria-hidden="true"
                  className="text-xl leading-none text-neutral-400 transition-transform group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="max-w-2xl pb-6 text-[14.5px] leading-relaxed text-neutral-600">
                {answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
