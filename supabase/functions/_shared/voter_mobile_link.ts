/** Validate the existing customer form and map it to the Developer API field names. */
export function normalizeVoterMobileLinkInput(input: Record<string, unknown>): Record<string, string> {
  const epicRaw = typeof input.epic === "string" ? input.epic : typeof input.epic_no === "string" ? input.epic_no : "";
  const mobileRaw = typeof input.mobile === "string" ? input.mobile : typeof input.mobile_no === "string" ? input.mobile_no : "";
  const epic = epicRaw.trim().toUpperCase();
  const mobile = mobileRaw.replace(/\D/g, "");
  if (!/^[A-Z0-9]{10}$/.test(epic)) throw new Error("Enter a valid 10-character alphanumeric EPIC number.");
  if (!/^\d{10}$/.test(mobile)) throw new Error("Enter a valid 10-digit mobile number.");
  return { epic, mobile };
}


/** Accept only a provider success that matches the submitted EPIC and mobile. */
export function normalizeVoterMobileLinkResult(
  value: unknown,
  input: Record<string, string>,
): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.status !== "string" || record.status.toLowerCase() !== "success" ||
      record.verification_status !== "SUCCESS") return null;
  const data = record.data && typeof record.data === "object"
    ? record.data as Record<string, unknown> : {};
  const voter = data.voter && typeof data.voter === "object"
    ? data.voter as Record<string, unknown> : {};
  const epic = typeof voter.epic === "string" ? voter.epic.trim().toUpperCase() : "";
  const mobile = typeof voter.mobile === "string" ? voter.mobile.replace(/\\D/g, "") : "";
  if (epic !== input.epic || mobile !== input.mobile) return null;
  const meta = record._meta && typeof record._meta === "object"
    ? record._meta as Record<string, unknown> : {};
  return {
    success: true,
    status: "success",
    verification_status: "SUCCESS",
    message: "Voter ID and mobile link verified successfully.",
    voter: {
      epic,
      mobile,
      name: typeof voter.name === "string" ? voter.name.slice(0, 100) : null,
      state: typeof voter.state === "string" ? voter.state.slice(0, 8) : null,
      message: typeof voter.message === "string" ? voter.message.slice(0, 120) : null,
    },
    cost_deducted: typeof meta.charged === "number" || typeof meta.charged === "string" ? meta.charged : null,
  };
}
