"use client";

import Clarity from "@microsoft/clarity";
import { useEffect } from "react";

/** Starts Microsoft Clarity once, in the browser. Rendered by SiteAnalytics only. */
export function ClarityInit({ projectId }: { projectId: string }) {
  useEffect(() => {
    Clarity.init(projectId);
  }, [projectId]);
  return null;
}
