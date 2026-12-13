import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { isValidLlPdfBase64, normalizeLlPdfInput } from "./ll_pdf.ts";

Deno.test("LL PDF input trims, uppercases and removes whitespace", () => {
  assertEquals(normalizeLlPdfInput({ idNumber: "  ll 51233333226 " }), {
    idNumber: "LL51233333226",
  });
});

Deno.test("LL PDF input rejects short, long and unsupported identifiers", () => {
  assertThrows(() => normalizeLlPdfInput({ idNumber: "123" }));
  assertThrows(() => normalizeLlPdfInput({ idNumber: "51233333226".repeat(3) }));
  assertThrows(() => normalizeLlPdfInput({ idNumber: "LL 5123333<script>" }));
  assertThrows(() => normalizeLlPdfInput({}));
});

Deno.test("LL PDF validator accepts a PDF signature and rejects invalid payloads", () => {
  assertEquals(isValidLlPdfBase64("JVBERi0xLjQK"), true);
  assertEquals(isValidLlPdfBase64("SGVsbG8gV29ybGQ="), false);
  assertEquals(isValidLlPdfBase64("not-base64"), false);
  assertEquals(isValidLlPdfBase64(""), false);
});
