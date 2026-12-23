"use client";

import { useState } from "react";
import { Check, Copy } from "@phosphor-icons/react/dist/ssr";

import { btnPrimary, btnSecondary } from "@/components/dashboard/nocturne/ui";
import { SHARE_CHANNELS, taggedLink, trafficLabel } from "@/lib/orders/traffic";

/**
 * One link per platform, each tagged with where it will be posted, so an order
 * can say which one brought the buyer (src/lib/orders/traffic.ts).
 */
export function ShareLinks({ url, message }: { url: string; message: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  async function copy(channel: string) {
    const link = taggedLink(url, channel);
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      setFailed(link); // shown, to copy by hand
      return;
    }
    setFailed(null);
    setCopied(channel);
    setTimeout(() => setCopied((now) => (now === channel ? null : now)), 1800);
  }

  return (
    <div>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(`${message} ${taggedLink(url, "whatsapp")}`)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={btnPrimary()}
      >
        Send on WhatsApp
      </a>

      <p className="mt-4 text-xs text-nk-neutral-500">Or copy the link for:</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {SHARE_CHANNELS.map((channel) => (
          <button
            key={channel}
            type="button"
            onClick={() => void copy(channel)}
            className={btnSecondary()}
          >
            {copied === channel ? (
              <Check size={13} className="text-nk-accent-300" />
            ) : (
              <Copy size={13} className="opacity-60" />
            )}
            <span className="sr-only">Copy link for </span>
            {trafficLabel(channel)}
          </button>
        ))}
      </div>
      <p role="status" className="mt-2 min-h-4 text-xs break-all text-nk-neutral-400">
        {failed
          ? `Copy this link: ${failed}`
          : copied
            ? `Link for ${trafficLabel(copied)} copied.`
            : ""}
      </p>
    </div>
  );
}
