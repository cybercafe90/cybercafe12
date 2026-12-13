import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { normalizeVoterMobileLinkInput } from "./voter_mobile_link.ts";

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
