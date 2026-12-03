import { ImageResponse } from "next/og";

import { SITE_CARD_ALT } from "@/lib/site-preview";

/**
 * PrimeCart's own link-preview card: what a merchant sees when the site's link
 * is shared on WhatsApp. Rendered once at build time.
 *
 * WhatsApp often crops the card to its centre square, so the headline and price
 * sit in the middle and the stock list runs off the bottom edge, like the hero.
 * Shops have their own card (src/app/store/[subdomain]/og/route.tsx).
 */

export const alt = SITE_CARD_ALT;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const HEADLINE = "Stop guessing what’s in stock.";
const PRICE = "GHS 89 / month · 14 days free";

/** Sample data, as in the hero (src/components/site/dashboard-preview.tsx). */
const ROWS = [
  { product: "Anker 20W charger", variant: "Black", stock: "10", note: "Just sold 2" },
  { product: "iPhone 15 case", variant: "Clear", stock: "4", note: "Low stock" },
];

/**
 * A font from Google Fonts, as the page uses, with only the letters the card
 * needs. Null if that fails: the card then uses the default font rather than
 * failing the build.
 */
async function googleFont(family: string, weight: number, text: string): Promise<ArrayBuffer | null> {
  try {
    const css = await fetch(
      `https://fonts.googleapis.com/css2?family=${family}:wght@${weight}&text=${encodeURIComponent(text)}`,
      { signal: AbortSignal.timeout(8000) }
    ).then((r) => (r.ok ? r.text() : ""));
    const src = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!src) return null;
    const font = await fetch(src, { signal: AbortSignal.timeout(8000) });
    return font.ok ? await font.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export default async function Image() {
  // Archivo for the headline and price, Geist for the rest: both must be
  // named, or letters missing from one subset fall back to the other.
  const bodyText = ["PrimeCart", ...ROWS.flatMap((r) => Object.values(r))].join("");
  const [archivo, geist] = await Promise.all([
    googleFont("Archivo", 800, HEADLINE + PRICE),
    googleFont("Geist", 400, bodyText),
  ]);
  const fonts = [
    ...(archivo ? [{ name: "Archivo", data: archivo, weight: 800 as const, style: "normal" as const }] : []),
    ...(geist ? [{ name: "Geist", data: geist, weight: 400 as const, style: "normal" as const }] : []),
  ];
  const display = archivo ? "Archivo" : undefined;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          background: "#f5f5f4",
          color: "#171717",
          fontFamily: geist ? "Geist" : undefined,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", marginTop: 52, fontSize: 30, color: "#404040" }}>
          <div
            style={{
              width: 40,
              height: 40,
              marginRight: 14,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 10,
              background: "#171717",
              color: "#ffffff",
              fontSize: 24,
            }}
          >
            P
          </div>
          PrimeCart
        </div>

        <div
          style={{
            marginTop: 26,
            maxWidth: 980,
            textAlign: "center",
            fontFamily: display,
            fontWeight: 800,
            fontSize: 84,
            lineHeight: 1,
            letterSpacing: "-0.04em",
          }}
        >
          {HEADLINE}
        </div>

        <div
          style={{
            marginTop: 30,
            padding: "14px 30px",
            borderRadius: 999,
            background: "#171717",
            color: "#ffffff",
            fontFamily: display,
            fontWeight: 800,
            fontSize: 34,
          }}
        >
          {PRICE}
        </div>

        {/* The dashboard, cropped by the bottom edge. */}
        <div
          style={{
            marginTop: 40,
            width: 860,
            display: "flex",
            flexDirection: "column",
            background: "#ffffff",
            border: "2px solid #e5e5e5",
            borderBottom: "none",
            borderRadius: "28px 28px 0 0",
            padding: "22px 34px 0",
          }}
        >
          {ROWS.map((row) => (
            <div
              key={row.product}
              style={{
                display: "flex",
                alignItems: "center",
                padding: "16px 0",
                borderBottom: "2px solid #f0f0f0",
                fontSize: 28,
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", flexGrow: 1 }}>
                <div>{row.product}</div>
                <div style={{ fontSize: 22, color: "#737373" }}>{row.variant}</div>
              </div>
              <div style={{ fontSize: 22, color: "#737373", marginRight: 34 }}>{row.note}</div>
              <div style={{ fontSize: 38 }}>{row.stock}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: fonts.length ? fonts : undefined,
    }
  );
}
