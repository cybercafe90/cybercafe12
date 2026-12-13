const MAX_DL_PDF_BASE64_LENGTH = 14_000_000;

/** Validate the citizen form fields and map them to the Developer API contract. */
export function normalizeDlPdfInput(input: Record<string, unknown>): Record<string, string> {
  const rawNumber = typeof input.dl_number === "string"
    ? input.dl_number
    : typeof input.dl === "string" ? input.dl : "";
  const dl_number = rawNumber.trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9-]{5,20}$/.test(dl_number)) {
    throw new Error("Enter a valid driving licence number.");
  }

  const dob = typeof input.dob === "string" ? input.dob.trim() : "";
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dob);
  if (!match) throw new Error("Date of birth must be DD-MM-YYYY.");
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  const validCalendarDate = date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  if (!validCalendarDate || year < 1900 || date.getTime() > Date.now()) {
    throw new Error("Enter a valid date of birth in DD-MM-YYYY format.");
  }

  return { dl_number, dob };
}

/** Accept only a bounded Base64 PDF whose decoded bytes begin with the PDF signature. */
export function isValidDlPdfBase64(value: string): boolean {
  if (!value || value.length > MAX_DL_PDF_BASE64_LENGTH ||
      value.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return false;
  }
  try {
    const decoded = atob(value.slice(0, 12));
    return decoded.startsWith("%PDF-");
  } catch {
    return false;
  }
}


/** Verify the provider result belongs to the exact requested licence and date of birth. */
export function normalizeDlPdfResult(
  value: unknown,
  input: Record<string, string>,
): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.status !== "string" || record.status.toLowerCase() !== "success" ||
      record.verification_status !== "SUCCESS") return null;
  const data = record.data && typeof record.data === "object"
    ? record.data as Record<string, unknown> : {};
  const dl = data.dl && typeof data.dl === "object"
    ? data.dl as Record<string, unknown> : {};
  const returnedNumber = typeof dl.dl_number === "string"
    ? dl.dl_number.trim().toUpperCase().replace(/\\s+/g, "") : "";
  const returnedDob = typeof dl.dob === "string" ? dl.dob.trim() : "";
  const requestedNumber = (input.dl_number || input.dl || "").trim().toUpperCase().replace(/\\s+/g, "");
  const requestedDob = (input.dob || "").trim();
  const pdf = typeof dl.pdf_base64 === "string" ? dl.pdf_base64 : "";
  if (!returnedNumber || returnedNumber !== requestedNumber ||
      !returnedDob || returnedDob !== requestedDob || !isValidDlPdfBase64(pdf)) return null;
  const meta = record._meta && typeof record._meta === "object"
    ? record._meta as Record<string, unknown> : {};
  return {
    success: true,
    status: "success",
    verification_status: "SUCCESS",
    message: "Driving licence PDF retrieved successfully.",
    dl_number: returnedNumber,
    dob: returnedDob,
    pdf_base64: pdf,
    pdf_size: typeof dl.pdf_size === "number" && Number.isFinite(dl.pdf_size) ? dl.pdf_size : null,
    cost_deducted: typeof meta.charged === "number" || typeof meta.charged === "string" ? meta.charged : null,
  };
}
