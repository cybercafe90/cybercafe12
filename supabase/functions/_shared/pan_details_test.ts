import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { normalizePanDetailsInput, normalizePanDetailsResult } from "./pan_details.ts";

Deno.test("normalizes valid PAN input to uppercase", () => {
  assertEquals(normalizePanDetailsInput({ pan: "aaaaa0000a" }), { pan: "AAAAA0000A" });
});

Deno.test("rejects invalid PAN length and characters before payment", () => {
  assertThrows(() => normalizePanDetailsInput({ pan: "AAAAA0000" }));
  assertThrows(() => normalizePanDetailsInput({ pan: "1234500000" }));
  assertThrows(() => normalizePanDetailsInput({ pan: "" }));
});

Deno.test("accepts complete provider details only when the PAN matches", () => {
  const response = {
    status: "success",
    data: { pan: { pan_number: "AAAAA0000A", name: "TEST CITIZEN", dob: "1980-01-01", gender: "F", gender_label: "Female" } },
    _meta: { charged: 4, balance_before: 100, balance_after: 96 },
  };
  assertEquals(normalizePanDetailsResult(response, "AAAAA0000A"), {
    pan_number: "AAAAA0000A", name: "TEST CITIZEN", dob: "1980-01-01", gender: "F", gender_label: "Female",
  });
  assertEquals(normalizePanDetailsResult(response, "BBBBB1111B"), null);
});

Deno.test("rejects impossible dates, unsupported gender and incomplete provider payloads", () => {
  const response = { status: "success", data: { pan: { pan_number: "AAAAA0000A", name: "TEST CITIZEN", dob: "1980-02-30", gender: "F" } } };
  assertEquals(normalizePanDetailsResult(response, "AAAAA0000A"), null);
  const unsupported = { status: "success", data: { pan: { pan_number: "AAAAA0000A", name: "TEST CITIZEN", dob: "1980-01-01", gender: "X" } } };
  assertEquals(normalizePanDetailsResult(unsupported, "AAAAA0000A"), null);
  assertEquals(normalizePanDetailsResult({ status: "success", data: {} }, "AAAAA0000A"), null);
});
