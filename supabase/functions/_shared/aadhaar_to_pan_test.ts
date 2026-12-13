import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { normalizeAadhaarToPanInput } from "./aadhaar_to_pan.ts";

Deno.test("accepts documented checksum-valid Aadhaar format", () => {
  assertEquals(normalizeAadhaarToPanInput({ aadhaar_number: "282796092650" }), { aadhaar_number: "282796092650" });
});

Deno.test("rejects invalid length and checksum before payment", () => {
  assertThrows(() => normalizeAadhaarToPanInput({ aadhaar_number: "123456789012" }));
  assertThrows(() => normalizeAadhaarToPanInput({ aadhaar_number: "28279609265" }));
  assertThrows(() => normalizeAadhaarToPanInput({ aadhaar_number: "abcdefgh1234" }));
});
