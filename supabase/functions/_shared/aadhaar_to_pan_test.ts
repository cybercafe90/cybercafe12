import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { normalizeAadhaarToPanInput, normalizeAadhaarToPanResult } from "./aadhaar_to_pan.ts";

Deno.test("accepts documented checksum-valid Aadhaar format", () => {
  assertEquals(normalizeAadhaarToPanInput({ aadhaar_number: "282796092650" }), { aadhaar_number: "282796092650" });
});

Deno.test("rejects invalid length and checksum before payment", () => {
  assertThrows(() => normalizeAadhaarToPanInput({ aadhaar_number: "123456789012" }));
  assertThrows(() => normalizeAadhaarToPanInput({ aadhaar_number: "28279609265" }));
  assertThrows(() => normalizeAadhaarToPanInput({ aadhaar_number: "abcdefgh1234" }));
});


Deno.test("accepts only a linked PAN response matching the submitted Aadhaar", () => {
  const input = { aadhaar_number: "282796092650" };
  const payload = { status: "success", data: { aadhaar_to_pan: {
    aadhaar_number: "282796092650", pan_number: "DNOPP3330N", linked: true,
  } }, _meta: { charged: 3.5, balance_before: 100, balance_after: 96.5 } };
  const normalized = normalizeAadhaarToPanResult(payload, input);
  assertEquals(normalized?.status, "success");
  assertEquals(normalized?.pan_number, "DNOPP3330N");
  assertEquals(normalized?.cost_deducted, 3.5);
  assertEquals(normalizeAadhaarToPanResult(payload, { aadhaar_number: "282796092651" }), null);
  assertEquals(normalizeAadhaarToPanResult({ ...payload, data: { aadhaar_to_pan: { ...payload.data.aadhaar_to_pan, linked: false } } }, input), null);
  assertEquals(normalizeAadhaarToPanResult({ ...payload, data: { aadhaar_to_pan: { ...payload.data.aadhaar_to_pan, pan_number: "INVALID" } } }, input), null);
});
