import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { isValidDlPdfBase64, normalizeDlPdfInput } from "./dl_pdf.ts";

Deno.test("DL PDF input maps legacy form fields to Developer API parameter names", () => {
  assertEquals(normalizeDlPdfInput({ dl: "br 0000000001816", dob: "01-01-2000" }), {
    dl_number: "BR0000000001816",
    dob: "01-01-2000",
  });
});

Deno.test("DL PDF input rejects malformed licence numbers and impossible dates", () => {
  assertThrows(() => normalizeDlPdfInput({ dl: "DL1", dob: "01-01-2000" }));
  assertThrows(() => normalizeDlPdfInput({ dl: "BR0000000001816", dob: "31-02-2000" }));
  assertThrows(() => normalizeDlPdfInput({ dl: "BR0000000001816", dob: "01-01-2099" }));
  assertThrows(() => normalizeDlPdfInput({ dl: "BR0000000001816", dob: "2000-01-01" }));
});

Deno.test("DL PDF validator accepts a PDF signature and rejects non-PDF or malformed Base64", () => {
  assertEquals(isValidDlPdfBase64("JVBERi0xLjQK"), true);
  assertEquals(isValidDlPdfBase64("SGVsbG8gV29ybGQ="), false);
  assertEquals(isValidDlPdfBase64("not-base64"), false);
  assertEquals(isValidDlPdfBase64(""), false);
});
