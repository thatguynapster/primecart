import Script from "next/script";

import { ClarityInit } from "@/components/site/clarity-init";

/**
 * Page analytics for the marketing page only (owner, 2026-12-03): Microsoft
 * Clarity and Contentsquare (formerly Hotjar). Both record how visitors use
 * the page, so they stay off the dashboard, where merchants see their buyers'
 * details, and off the shops, whose customers aren't ours. The Privacy Policy
 * names them (section 5).
 *
 * Production only, so dev and preview visits don't count. The ids are public:
 * they appear in the page anyway.
 */
const CLARITY_PROJECT_ID = "znfggwo1aw";
const CONTENTSQUARE_TAG_ID = "654ec2b5336d3";

export function SiteAnalytics() {
  if (process.env.VERCEL_ENV !== "production") return null;

  return (
    <>
      <ClarityInit projectId={CLARITY_PROJECT_ID} />
      <Script
        src={`https://t.contentsquare.net/uxa/${CONTENTSQUARE_TAG_ID}.js`}
        strategy="afterInteractive"
      />
    </>
  );
}
