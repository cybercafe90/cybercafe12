/** Validate the existing customer form and map it to the Developer API field names. */
export function normalizeVoterMobileLinkInput(input: Record<string, unknown>): Record<string, string> {
  const epicRaw = typeof input.epic === "string" ? input.epic : typeof input.epic_no === "string" ? input.epic_no : "";
  const mobileRaw = typeof input.mobile === "string" ? input.mobile : typeof input.mobile_no === "string" ? input.mobile_no : "";
  const epic = epicRaw.trim().toUpperCase();
  const mobile = mobileRaw.replace(/\\D/g, "");
  if (!/^[A-Z0-9]{10}$/.test(epic)) throw new Error("Enter a valid 10-character alphanumeric EPIC number.");
  if (!/^\\d{10}$/.test(mobile)) throw new Error("Enter a valid 10-digit mobile number.");
  return { epic, mobile };
}
