import assert from "node:assert/strict";
import { test } from "node:test";

import {
  cleanTag,
  decodeSignupSource,
  encodeSignupSource,
  sourceFromQuery,
} from "./signup-source.ts";

const q = (s: string) => new URLSearchParams(s);

test("reads utm_source and utm_campaign from the landing URL", () => {
  assert.deepEqual(sourceFromQuery(q("utm_source=dm&utm_campaign=dec_launch")), {
    source: "dm",
    campaign: "dec_launch",
  });
  assert.deepEqual(sourceFromQuery(q("utm_source=WhatsApp_Status")), {
    source: "whatsapp_status",
    campaign: null,
  });
});

test("no source, or one that isn't a plain tag, records nothing", () => {
  assert.equal(sourceFromQuery(q("utm_campaign=dec")), null);
  assert.equal(sourceFromQuery(q("utm_source=")), null);
  assert.equal(sourceFromQuery(q("utm_source=%3Cscript%3E")), null);
  assert.equal(sourceFromQuery(q(`utm_source=${"a".repeat(41)}`)), null);
  assert.equal(cleanTag("dm.x"), null);
});

test("a bad campaign is dropped, the source kept", () => {
  assert.deepEqual(sourceFromQuery(q("utm_source=x&utm_campaign=a%20b")), {
    source: "x",
    campaign: null,
  });
});

test("the cookie round-trips, and a tampered one is ignored", () => {
  for (const s of [
    { source: "dm", campaign: null },
    { source: "walkin", campaign: "circle-1" },
  ]) {
    assert.deepEqual(decodeSignupSource(encodeSignupSource(s)), s);
  }
  assert.equal(decodeSignupSource(undefined), null);
  assert.equal(decodeSignupSource("dm.dec.extra"), null);
  assert.equal(decodeSignupSource("dm.<b>"), null);
  assert.equal(decodeSignupSource("{\"source\":\"dm\"}"), null);
});
