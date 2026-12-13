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
