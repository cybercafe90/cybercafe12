const MAX_RC_PDF_BASE64_LENGTH = 14_000_000;

/** Normalize the Developer API contract while accepting legacy form field names. */
export function normalizeRcPdfInput(input: Record<string, unknown>): Record<string, string> {
  const vehicleNumberRaw = typeof input.vehicle_number === "string"
    ? input.vehicle_number
    : typeof input.rcno === "string" ? input.rcno : "";
  const vehicle_number = vehicleNumberRaw.toUpperCase().replace(/[\\s-]/g, "");
  if (!/^[A-Z]{2}\\d{1,2}[A-Z]{1,3}\\d{1,4}$/.test(vehicle_number)) {
    throw new Error("Enter a valid vehicle registration number, for example UP41AJ1234.");
  }

  let type = typeof input.type === "string" ? input.type.toLowerCase() : "";
  if (!type) {
    const legacyChipType = input.chiptype == null || input.chiptype === "" ? "2" : String(input.chiptype);
    if (legacyChipType !== "1" && legacyChipType !== "2") {
      throw new Error("Choose Chip or Non-Chip RC format.");
    }
    type = legacyChipType === "1" ? "chip" : "nonchip";
  }
  if (type !== "chip" && type !== "nonchip") {
    throw new Error("RC card format must be chip or nonchip.");
  }
  return { vehicle_number, type };
}

/** Parse a provider charge from the documented _meta.charged field. */
export function parseProviderCost(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\\d+(?:\\.\\d{1,2})?$/.test(value.trim())) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function isValidRcPdfBase64(value: string): boolean {
  return value.length > 0 && value.length <= MAX_RC_PDF_BASE64_LENGTH &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}
