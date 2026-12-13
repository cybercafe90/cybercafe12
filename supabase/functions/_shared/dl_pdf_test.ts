import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { isValidDlPdfBase64, normalizeDlPdfInput, normalizeDlPdfResult } from "./dl_pdf.ts";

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


Deno.test("DL PDF result requires verified status and exact DL number and DOB match", () => {
  const payload = {
    status: "success",
    verification_status: "SUCCESS",
    message: "Driving Licence PDF retrieved successfully.",
    data: { dl: {
      dl_number: "BR0000000001816",
      dob: "01-01-2000",
      pdf_base64: "JVBERi0xLjQK",
      pdf_size: 9,
    } },
    _meta: { charged: 6, balance_before: 100, balance_after: 94 },
  };
  const input = { dl_number: "BR0000000001816", dob: "01-01-2000" };
  const normalized = normalizeDlPdfResult(payload, input);
  assertEquals(normalized?.status, "success");
  assertEquals(normalized?.verification_status, "SUCCESS");
  assertEquals(normalized?.cost_deducted, 6);
  assertEquals(normalizeDlPdfResult(payload, { ...input, dl_number: "DL0000000000001" }), null);
  assertEquals(normalizeDlPdfResult(payload, { ...input, dob: "02-01-2000" }), null);
  assertEquals(normalizeDlPdfResult({ ...payload, verification_status: "FAILED" }, input), null);
});
