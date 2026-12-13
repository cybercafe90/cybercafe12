const MAX_RC_PDF_BASE64_LENGTH = 14_000_000;

/** Normalize and validate the customer vehicle-registration form. */
export function normalizeRcPdfInput(input: Record<string, unknown>): Record<string, string> {
  const raw = typeof input.rcno === "string"
    ? input.rcno
    : typeof input.vehicle_number === "string" ? input.vehicle_number : "";
  const rcno = raw.toUpperCase().replace(/[\s-]/g, "");
  if (!/^[A-Z]{2}\d{1,2}[A-Z]{1,3}\d{1,4}$/.test(rcno)) {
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


/** Normalize the Developer API RC PDF contract. The documented type is chip/nonchip. */
export function normalizeDeveloperRcPdfInput(input: Record<string, unknown>): Record<string, string> {
  const raw = typeof input.vehicle_number === "string" ? input.vehicle_number
    : typeof input.rcno === "string" ? input.rcno : "";
  const vehicle_number = raw.trim().toUpperCase().replace(/[\\s-]/g, "");
  if (!/^[A-Z]{2}\\d{1,2}[A-Z]{1,3}\\d{1,4}$/.test(vehicle_number)) {
    throw new Error("Enter a valid vehicle registration number.");
  }
  const rawType = typeof input.type === "string" ? input.type.trim().toLowerCase() : "";
  const type = rawType || "nonchip";
  if (type !== "chip" && type !== "nonchip") throw new Error("RC type must be chip or nonchip.");
  return { vehicle_number, type };
}

/** Validate the Developer API RC PDF response and return only the requested document. */
export function normalizeDeveloperRcPdfResult(value: unknown, input: Record<string, string>): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  const root = value as Record<string, unknown>;
  if (typeof root.status !== "string" || root.status.toLowerCase() !== "success") return null;
  const data = root.data && typeof root.data === "object" ? root.data as Record<string, unknown> : {};
  const rc = data.rc_pdf && typeof data.rc_pdf === "object" ? data.rc_pdf as Record<string, unknown> : {};
  const pdf = typeof rc.pdf_base64 === "string" ? rc.pdf_base64 : "";
  if (!isValidRcPdfBase64(pdf)) return null;
  const returnedVehicle = typeof rc.vehicle_number === "string"
    ? rc.vehicle_number.trim().toUpperCase().replace(/[\\s-]/g, "")
    : typeof rc.vehicle_no === "string" ? rc.vehicle_no.trim().toUpperCase().replace(/[\\s-]/g, "") : "";
  if (returnedVehicle && returnedVehicle !== input.vehicle_number) return null;
  const meta = root._meta && typeof root._meta === "object" ? root._meta as Record<string, unknown> : {};
  return {
    success: true,
    status: "success",
    message: "Vehicle Registration Certificate PDF retrieved successfully.",
    vehicle_number: input.vehicle_number,
    type: input.type,
    pdf_base64: pdf,
    pdf_size: typeof rc.pdf_size === "number" && Number.isFinite(rc.pdf_size) ? rc.pdf_size : null,
    cost_deducted: parseProviderCost(meta.charged),
  };
}
