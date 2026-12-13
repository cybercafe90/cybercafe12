const MAX_LL_PDF_BASE64_LENGTH = 14_000_000;

/** Normalize the Learner Licence application identifier for the Developer API. */
export function normalizeLlPdfInput(input: Record<string, unknown>): Record<string, string> {
  const raw = typeof input.idNumber === "string" ? input.idNumber : "";
  const idNumber = raw.trim().toUpperCase().replace(/\\s+/g, "");
  if (!/^[A-Z0-9/-]{5,25}$/.test(idNumber)) {
    throw new Error("Enter a valid Learner Licence application / ID number.");
  }
  return { idNumber };
}

/** Accept only bounded Base64 whose decoded prefix is the PDF signature. */
export function isValidLlPdfBase64(value: string): boolean {
  if (!value || value.length > MAX_LL_PDF_BASE64_LENGTH ||
      value.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return false;
  }
  try {
    return atob(value.slice(0, 12)).startsWith("%PDF-");
  } catch {
    return false;
  }
}
