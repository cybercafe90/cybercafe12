import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { isValidRcPdfBase64, normalizeRcPdfInput, parseProviderCost, normalizeDeveloperRcPdfInput, normalizeDeveloperRcPdfResult } from "./rc_pdf.ts";

Deno.test("RC PDF request defaults card layout and chip type to provider defaults", () => {
  assertEquals(normalizeRcPdfInput({ rcno: "up41 aj 1234" }), {
    rcno: "UP41AJ1234", cardtype: "2", chiptype: "2",
  });
});

Deno.test("RC PDF request accepts documented card and chip options", () => {
  assertEquals(normalizeRcPdfInput({ rcno: "UP41AJ1234", cardtype: 3, chiptype: 1 }), {
    rcno: "UP41AJ1234", cardtype: "3", chiptype: "1",
  });
});

Deno.test("RC PDF request rejects invalid registration and option values", () => {
  assertThrows(() => normalizeRcPdfInput({ rcno: "INVALID" }));
  assertThrows(() => normalizeRcPdfInput({ rcno: "UP41AJ1234", cardtype: 4 }));
  assertThrows(() => normalizeRcPdfInput({ rcno: "UP41AJ1234", chiptype: 3 }));
});

Deno.test("provider cost parser accepts decimal strings and numbers only", () => {
  assertEquals(parseProviderCost("10.00"), 10);
  assertEquals(parseProviderCost(7), 7);
  assertEquals(parseProviderCost("not-a-number"), null);
  assertEquals(parseProviderCost(-1), null);
  assertEquals(parseProviderCost("10.999"), null);
});

Deno.test("RC PDF validator requires a bounded Base64 PDF signature", () => {
  assertEquals(isValidRcPdfBase64("JVBERi0xLjQK"), true);
  assertEquals(isValidRcPdfBase64("SGVsbG8gV29ybGQ="), false);
  assertEquals(isValidRcPdfBase64("not-base64"), false);
  assertEquals(isValidRcPdfBase64(""), false);
});


Deno.test("Developer RC PDF input defaults to nonchip", () => {
  assertEquals(normalizeDeveloperRcPdfInput({ vehicle_number: "MH14 KW 1234" }), {
    vehicle_number: "MH14KW1234", type: "nonchip",
  });
});

Deno.test("Developer RC PDF input accepts chip and rejects invalid values", () => {
  assertEquals(normalizeDeveloperRcPdfInput({ vehicle_number: "MH14KW1234", type: "chip" }), {
    vehicle_number: "MH14KW1234", type: "chip",
  });
  assertThrows(() => normalizeDeveloperRcPdfInput({ vehicle_number: "MH14KW1234", type: "unknown" }));
  assertThrows(() => normalizeDeveloperRcPdfInput({ vehicle_number: "not-a-registration" }));
});

Deno.test("Developer RC PDF response validates nested Base64 PDF and provider charge", () => {
  assertEquals(normalizeDeveloperRcPdfResult({
    status: "success",
    data: { rc_pdf: { pdf_base64: "JVBERi0xLjQK", pdf_size: 9, vehicle_number: "MH14KW1234" } },
    _meta: { charged: 7, balance_left: 123 },
  }, { vehicle_number: "MH14KW1234", type: "nonchip" }), {
    success: true, status: "success",
    message: "Vehicle Registration Certificate PDF retrieved successfully.",
    vehicle_number: "MH14KW1234", type: "nonchip",
    pdf_base64: "JVBERi0xLjQK", pdf_size: 9, cost_deducted: 7,
  });
});

Deno.test("Developer RC PDF response rejects invalid and mismatched PDFs", () => {
  assertEquals(normalizeDeveloperRcPdfResult({
    status: "success", data: { rc_pdf: { pdf_base64: "not-a-pdf" } },
  }, { vehicle_number: "MH14KW1234", type: "nonchip" }), null);
  assertEquals(normalizeDeveloperRcPdfResult({
    status: "success", data: { rc_pdf: { pdf_base64: "JVBERi0xLjQK", vehicle_number: "DL01AB1234" } },
  }, { vehicle_number: "MH14KW1234", type: "nonchip" }), null);
});
