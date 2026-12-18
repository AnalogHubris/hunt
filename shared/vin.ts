/** VIN math: normalization, ISO 3779 / 49 CFR 565 check digit, model-year decode, a small WMI table. */

const TRANSLIT: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
const YEAR_CODES = "ABCDEFGHJKLMNPRSTVWXY123456789";

const WMI: Record<string, string> = {
  "1HG": "Honda (USA)", "2HG": "Honda (Canada)", "JHM": "Honda (Japan)",
  "5TD": "Toyota (USA)", "4T1": "Toyota (USA)", "4T3": "Toyota (USA)",
  JTD: "Toyota (Japan)", JTE: "Toyota (Japan)", JTN: "Toyota (Japan)",
  "1FT": "Ford (USA, truck)", "1FA": "Ford (USA)", "1G1": "Chevrolet (USA)",
  "5NP": "Hyundai (USA)", KMH: "Hyundai (Korea)", KNA: "Kia (Korea)",
  "4S4": "Subaru (USA)", "1C4": "Chrysler (USA)",
};

export function normalizeVin(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, "");
}

export function vinCharValue(c: string): number {
  if (/[0-9]/.test(c)) return Number(c);
  const v = TRANSLIT[c];
  if (v === undefined) throw new Error("Invalid VIN character: " + c);
  return v;
}

export function computeCheckDigit(vin: string): string {
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += vinCharValue(vin[i]) * WEIGHTS[i];
  const r = sum % 11;
  return r === 10 ? "X" : String(r);
}

export interface VinValidation {
  vin: string;
  valid: boolean;
  checkDigitOk: boolean;
  errors: string[];
}

export function validateVin(raw: string): VinValidation {
  const vin = normalizeVin(raw);
  const errors: string[] = [];
  if (vin.length !== 17) errors.push("VIN must be 17 characters (got " + vin.length + ").");
  if (/[IOQ]/.test(vin)) errors.push("VINs never contain I, O or Q.");
  if (vin.length === 17 && /[^A-HJ-NPR-Z0-9]/.test(vin)) errors.push("VIN contains characters outside A–H, J–N, P, R–Z and 0–9.");
  let checkDigitOk = false;
  if (errors.length === 0) {
    checkDigitOk = computeCheckDigit(vin) === vin[8];
    if (!checkDigitOk) errors.push("Check digit (position 9) does not match. Typo, or a made-up VIN.");
  }
  return { vin, valid: errors.length === 0, checkDigitOk, errors };
}

/** Candidate model years for position 10 (codes repeat every 30 years). Newest first, capped at maxYear. */
export function decodeModelYears(vin: string, maxYear = new Date().getFullYear() + 1): number[] {
  const code = normalizeVin(vin)[9];
  const idx = YEAR_CODES.indexOf(code ?? "");
  if (idx < 0) return [];
  const years: number[] = [];
  for (let y = 1980 + idx; y <= maxYear; y += 30) years.push(y);
  return years.reverse();
}

export function decodeWmi(vin: string): string | undefined {
  return WMI[normalizeVin(vin).slice(0, 3)];
}
