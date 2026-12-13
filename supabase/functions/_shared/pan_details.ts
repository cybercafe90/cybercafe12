/** Validate PAN input before creating a paid order. */
export function normalizePanDetailsInput(input: Record<string, unknown>): Record<string, string> {
  const raw = typeof input.pan === "string" ? input.pan : "";
  const pan = raw.trim().toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
    throw new Error("Enter a valid 10-character PAN number.");
  }
  return { pan };
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day && year >= 1900 && date.getTime() <= Date.now();
}

/** Accept only complete, well-formed data for the exact PAN requested. */
export function normalizePanDetailsResult(value: unknown, requestedPan: string): {
  pan_number: string;
  name: string;
  dob: string;
  gender: "M" | "F" | "O";
  gender_label: string;
} | null {
  if (!value || typeof value !== "object") return null;
  const root = value as Record<string, unknown>;
  if (root.status !== "success") return null;
  const data = root.data && typeof root.data === "object" ? root.data as Record<string, unknown> : {};
  const panData = data.pan && typeof data.pan === "object" ? data.pan as Record<string, unknown> : {};
  const pan = typeof panData.pan_number === "string" ? panData.pan_number.trim().toUpperCase() : "";
  const name = typeof panData.name === "string" ? panData.name.trim().replace(/\s+/g, " ") : "";
  const gender = typeof panData.gender === "string" ? panData.gender.trim().toUpperCase() : "";
  const dob = panData.dob;
  if (pan !== requestedPan || !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan) ||
      !name || name.length > 120 || /[<>]/.test(name) || !isIsoDate(dob) ||
      !["M", "F", "O"].includes(gender)) return null;
  const label = gender === "M" ? "Male" : gender === "F" ? "Female" : "Other";
  return {
    pan_number: pan,
    name,
    dob,
    gender: gender as "M" | "F" | "O",
    gender_label: label,
  };
}
