/** Validate Aadhaar format and Verhoeff checksum before any payment is created. */
function verhoeffValid(value: string): boolean {
  const d = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,4,3,2,1,5,6,7,8,0]];
  const p = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
  let checksum = 0;
  for (let i = 0; i < value.length; i++) checksum = d[checksum][p[(value.length - 1 - i) % 8][Number(value[i])]];
  return checksum === 0;
}

export function normalizeAadhaarToPanInput(input: Record<string, unknown>): Record<string, string> {
  const raw = typeof input.aadhaar_number === "string" ? input.aadhaar_number : "";
  const aadhaar = raw.replace(/\D/g, "");
  if (!/^\d{12}$/.test(aadhaar) || !verhoeffValid(aadhaar)) {
    throw new Error("Enter a valid 12-digit Aadhaar number.");
  }
  return { aadhaar_number: aadhaar };
}


/** Accept only a linked PAN response for the exact submitted Aadhaar. */
export function normalizeAadhaarToPanResult(value: unknown, input: Record<string, string>): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.status !== "string" || record.status.toLowerCase() !== "success") return null;
  const data = record.data && typeof record.data === "object" ? record.data as Record<string, unknown> : {};
  const details = data.aadhaar_to_pan && typeof data.aadhaar_to_pan === "object"
    ? data.aadhaar_to_pan as Record<string, unknown> : {};
  const aadhaar = typeof details.aadhaar_number === "string" ? details.aadhaar_number.replace(/\D/g, "") : "";
  const pan = typeof details.pan_number === "string" ? details.pan_number.trim().toUpperCase() : "";
  if (aadhaar !== input.aadhaar_number || details.linked !== true || !/^[A-Z]{5}\d{4}[A-Z]$/.test(pan)) return null;
  const meta = record._meta && typeof record._meta === "object" ? record._meta as Record<string, unknown> : {};
  const charged = typeof meta.charged === "number" && Number.isFinite(meta.charged) && meta.charged >= 0
    ? meta.charged
    : typeof meta.charged === "string" && /^\d+(?:\.\d{1,2})?$/.test(meta.charged) ? Number(meta.charged) : null;
  return { success: true, status: "success", message: "Linked PAN retrieved successfully.",
    aadhaar_number: aadhaar, pan_number: pan, linked: true, cost_deducted: charged };
}
