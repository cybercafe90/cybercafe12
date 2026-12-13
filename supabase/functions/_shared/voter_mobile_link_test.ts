import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { normalizeVoterMobileLinkInput, normalizeVoterMobileLinkResult } from "./voter_mobile_link.ts";

Deno.test("maps existing customer fields to Developer API fields", () => {
  assertEquals(normalizeVoterMobileLinkInput({ epic_no: "run1658517", mobile_no: "9876543210" }), {
    epic: "RUN1658517", mobile: "9876543210",
  });
});

Deno.test("accepts documented API field names", () => {
  assertEquals(normalizeVoterMobileLinkInput({ epic: "RUN1658517", mobile: "9876543210" }), {
    epic: "RUN1658517", mobile: "9876543210",
  });
});

Deno.test("rejects invalid EPIC and mobile values", () => {
  assertThrows(() => normalizeVoterMobileLinkInput({ epic: "RUN123", mobile: "9876543210" }));
  assertThrows(() => normalizeVoterMobileLinkInput({ epic: "RUN1658517", mobile: "12345" }));
});


Deno.test("accepts only successful voter result matching submitted EPIC and mobile", () => {
  const input = { epic: "RUN1658517", mobile: "9876543210" };
  const payload = {
    status: "success",
    message: "Voter ID and mobile linked successfully.",
    verification_status: "SUCCESS",
    data: { voter: {
      epic: "RUN1658517",
      mobile: "9876543210",
      name: "RAJU RAM",
      state: "WB",
      message: "Mobile Linked Successfully",
    } },
    _meta: { charged: 10, balance_before: 100, balance_after: 90 },
  };
  const normalized = normalizeVoterMobileLinkResult(payload, input);
  assertEquals(normalized?.status, "success");
  assertEquals(normalized?.verification_status, "SUCCESS");
  assertEquals(normalized?.cost_deducted, 10);
  assertEquals(normalizeVoterMobileLinkResult(payload, { ...input, epic: "ABC1234567" }), null);
  assertEquals(normalizeVoterMobileLinkResult(payload, { ...input, mobile: "9999999999" }), null);
  assertEquals(normalizeVoterMobileLinkResult({ ...payload, verification_status: "FAILED" }, input), null);
});
