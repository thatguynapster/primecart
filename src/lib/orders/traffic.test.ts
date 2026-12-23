import assert from "node:assert/strict";
import { test } from "node:test";

import { isObjectId } from "../db/object-id.ts";
import { decodeSignupSource, encodeSignupSource } from "../signup-source.ts";
import { SHARE_CHANNELS, taggedLink, trafficFromVisit, trafficLabel } from "./traffic.ts";

const none = new URLSearchParams();
const visit = (query: string, referrer?: string) =>
  trafficFromVisit(new URLSearchParams(query), referrer);

test("the link's tag wins over the referring site", () => {
  assert.deepEqual(visit("utm_source=whatsapp", "https://l.instagram.com/"), {
    source: "whatsapp",
    campaign: null,
  });
  assert.deepEqual(visit("utm_source=IG&utm_campaign=xmas"), {
    source: "instagram",
    campaign: "xmas",
  });
});

test("an unusable tag falls back to the referring site", () => {
  assert.equal(visit("utm_source=%3Cscript%3E"), null);
  assert.equal(visit("utm_source=%3Cscript%3E", "https://t.co/abc")?.source, "x");
});

test("reads the platforms that send a referrer", () => {
  const cases: [string, string][] = [
    ["https://l.instagram.com/", "instagram"],
    ["https://www.instagram.com/", "instagram"],
    ["https://lm.facebook.com/", "facebook"],
    ["https://web.whatsapp.com/", "whatsapp"],
    ["https://www.tiktok.com/", "tiktok"],
    ["https://www.google.com/", "google"],
    ["https://www.google.com.gh/", "google"],
  ];
  for (const [referrer, source] of cases) {
    assert.equal(trafficFromVisit(none, referrer)?.source, source, referrer);
  }
});

test("ignores the shop itself, Paystack, lookalikes and nonsense", () => {
  for (const referrer of [
    null,
    "",
    "not a url",
    "https://aura-stone.primecart.app/products",
    "https://checkout.paystack.com/",
    "https://notinstagram.com/",
    "https://instagram.com.evil.example/",
    "https://mail.google.com/",
  ]) {
    assert.equal(trafficFromVisit(none, referrer), null, String(referrer));
  }
});

test("a prototype name is just an unknown tag", () => {
  assert.equal(visit("utm_source=constructor")?.source, "constructor");
  assert.equal(trafficLabel("constructor"), "constructor");
});

test("every shared link comes back as the platform it was made for", () => {
  for (const channel of SHARE_CHANNELS) {
    const link = new URL(taggedLink("https://kofi.primecart.app/products/abc", channel));
    const found = trafficFromVisit(link.searchParams, null);
    assert.equal(found?.source, channel);
    assert.notEqual(trafficLabel(channel), channel);
    assert.deepEqual(decodeSignupSource(encodeSignupSource(found!)), found);
  }
  assert.equal(
    taggedLink("https://kofi.primecart.app", "whatsapp"),
    "https://kofi.primecart.app/?utm_source=whatsapp"
  );
});

test("only a 24-character hex id can be a record id", () => {
  assert.equal(isObjectId("6b2bcd6b53ff341a980a3bae"), true);
  for (const id of ["", "abc", "6b2bcd6b53ff341a980a3bag", "6b2bcd6b53ff341a980a3bae0"]) {
    assert.equal(isObjectId(id), false, id);
  }
});
