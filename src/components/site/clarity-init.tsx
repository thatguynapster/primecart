"use client";

import Clarity from "@microsoft/clarity";
import { useEffect } from "react";

/**
 * Starts Microsoft Clarity once, in the browser, and names the two clicks that
 * matter: sign-up and WhatsApp. One listener, so a new button is counted
 * without doing anything. Rendered by SiteAnalytics only.
 */
export function ClarityInit({ projectId }: { projectId: string }) {
  useEffect(() => {
    Clarity.init(projectId);

    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      const href = link?.getAttribute("href") ?? "";
      if (href.startsWith("/sign-up")) Clarity.event("sign_up_click");
      else if (href.startsWith("https://wa.me/")) Clarity.event("whatsapp_click");
    };
    // Capture: runs before the link's own handler starts the page change.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [projectId]);
  return null;
}
