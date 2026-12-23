import type { Metadata } from "next";
import { Archivo, Geist, Geist_Mono, Inter } from "next/font/google";
import { getSiteOrigin } from "@/lib/domain";
import { SITE_OPEN_GRAPH } from "@/lib/site-preview";
import "./globals.css";

// Body and UI. Bound to --font-sans, which globals.css expects.
const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

// Display. Archivo carries real weight at large sizes and tightens well, which
// is what the headline treatment needs; Geist stays for everything else so the
// two roles read as deliberately different rather than one family stretched.
const archivo = Archivo({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The merchant dashboard's face. Nocturne specifies Inter 400/500/600, with
// headings never heavier than 500.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const title = "PrimeCart — stock, orders and your own shop link";
const description =
  "Keep inventory, orders and an online storefront in one place. Built for shops in Ghana. GHS 89/month, everything included. 14-day free trial. Online checkout optional: 3% per order, payment fees included.";

// The card image is ./opengraph-image.tsx. Shops replace all of this with their
// own (store/[subdomain]/layout.tsx).
export const metadata: Metadata = {
  metadataBase: new URL(getSiteOrigin()),
  title,
  description,
  openGraph: {
    ...SITE_OPEN_GRAPH,
    url: "/",
    title,
    description: "Stock, orders and your own shop link, in one place. Built for shops in Ghana. GHS 89 a month, 14 days free.",
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${archivo.variable} ${geistMono.variable} ${inter.variable} h-full antialiased motion-safe:scroll-smooth`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
