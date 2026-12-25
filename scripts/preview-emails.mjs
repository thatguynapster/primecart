/**
 * Every email PrimeCart sends, on one page, with made-up data. Dev only: it
 * reads no database.
 *
 *   npm run email:preview                         writes email-preview.html
 *   npm run email:preview -- --send you@example.com
 *
 * --send delivers one of each to your own inbox through Resend, to check them
 * in real email apps. Each one counts towards Resend's daily limit.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Resend } from "resend";

import { OTHER_SAMPLES, allSamples, orderSamples } from "../src/lib/notifications/samples.ts";
import { senderAddress } from "../src/lib/notifications/sender.ts";

const [flag, to] = process.argv.slice(2);

if (flag === "--send") {
  await sendAll(to);
} else if (flag) {
  console.error("Unknown option. Use --send you@example.com, or nothing.");
  process.exit(1);
} else {
  writePage();
}

function writePage() {
  const escape = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const cards = allSamples()
    .map(
      ({ name, to: who, email }) => `<section><h2>${escape(name)}</h2><p>To the ${who}. Subject: <b>${escape(email.subject)}</b></p>
<iframe srcdoc="${escape(email.html)}" onload="this.style.height=this.contentDocument.documentElement.scrollHeight+'px'"></iframe>
<details><summary>Plain text</summary><pre>${escape(email.text)}</pre></details></section>`
    )
    .join("\n");
  const file = resolve("email-preview.html");
  writeFileSync(
    file,
    `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>PrimeCart emails</title>
<style>body{font:15px system-ui;margin:24px;background:#fff;color:#111}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,400px),1fr));gap:32px}h2{font-size:17px;margin:0}iframe{width:100%;height:600px;border:1px solid #ccc}pre{white-space:pre-wrap}</style>
<h1>PrimeCart emails</h1><main>${cards}</main></html>`
  );
  console.log(`Open ${file}`);
}

async function sendAll(address) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address ?? "")) {
    console.error("Give one email address: npm run email:preview -- --send you@example.com");
    process.exit(1);
  }
  if (!process.env.RESEND_API_KEY) {
    console.error("RESEND_API_KEY is not set in .env.");
    process.exit(1);
  }
  const resend = new Resend(process.env.RESEND_API_KEY);
  const from = process.env.NOTIFICATIONS_FROM_EMAIL || "PrimeCart <onboarding@resend.dev>";
  const samples = [...orderSamples("delivery fee"), ...OTHER_SAMPLES];

  let failed = 0;
  for (const { name, to: who, email } of samples) {
    const { error } = await resend.emails.send({
      from: senderAddress(from, who === "buyer" ? "Aura & Stone via PrimeCart" : null),
      to: address,
      subject: `[Test] ${email.subject}`,
      html: email.html,
      text: email.text,
    });
    if (error) failed += 1;
    console.log(`${error ? `FAILED (${error.message})` : "sent"}  ${name}`);
    // Resend accepts two a second.
    await new Promise((done) => setTimeout(done, 600));
  }
  console.log(`${samples.length - failed} of ${samples.length} sent to ${address}.`);
  if (failed) process.exit(1);
}
