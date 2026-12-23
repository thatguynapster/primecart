import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MAX_PAYMENT_DETAILS, cleanPaymentDetails } from "./payment-details.ts";

describe("cleanPaymentDetails", () => {
  it("treats empty, blank and non-text input as no details", () => {
    for (const input of ["", "  \r\n ", null, undefined, 5]) {
      assert.deepEqual(cleanPaymentDetails(input), { ok: true, details: null });
    }
  });

  it("keeps separate lines and tidies line breaks", () => {
    assert.deepEqual(cleanPaymentDetails(" MTN MoMo 024 400 0000\r\nAma Mensah "), {
      ok: true,
      details: "MTN MoMo 024 400 0000\nAma Mensah",
    });
  });

  it("rejects text over the limit", () => {
    assert.equal(cleanPaymentDetails("a".repeat(MAX_PAYMENT_DETAILS)).ok, true);
    assert.equal(cleanPaymentDetails("a".repeat(MAX_PAYMENT_DETAILS + 1)).ok, false);
  });
});
