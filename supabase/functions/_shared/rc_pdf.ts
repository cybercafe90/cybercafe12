const MAX_RC_PDF_BASE64_LENGTH = 14_000_000;

/** Normalize the legacy customer form and preserve the SMM Top Server request contract. */
export function normalizeRcPdfInput(input: Record<string, unknown>): Record<string, string> {
  const raw = typeof input.rcno === "string"
    ? input.rcno
    : typeof input.vehicle_number === "string" ? input.vehicle_number : "";
  const rcno = raw.toUpperCase().replace(/[\\s-]/g, "");
  if (!/^[A-Z]{2}\\d{1,2}[A-Z]{1,3}\\d{1,4}$/.test(rcno)) {
    throw new Error("Enter a valid vehicle registration number, for example UP41AJ1234.");
  }
  const cardtype = input.cardtype == null || input.cardtype === "" ? "2" : String(input.cardtype);
  const chiptype = input.chiptype == null || input.chiptype === "" ? "2" : String(input.chiptype);
  if (!["1", "2", "3"].includes(cardtype)) throw new Error("RC card layout must be 1, 2 or 3.");
  if (!["1", "2"].includes(chiptype)) throw new Error("RC chip type must be 1 (Chip) or 2 (Non-Chip).");
  return { rcno, cardtype, chiptype };
}

/** Parse a provider charge from the documented _meta.charged field. */
export function parseProviderCost(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function isValidRcPdfBase64(value: string): boolean {
  if (!value || value.length > MAX_RC_PDF_BASE64_LENGTH || value.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return false;
  try {
    return atob(value.slice(0, 12)).startsWith("%PDF-");
  } catch {
    return false;
  }
}
