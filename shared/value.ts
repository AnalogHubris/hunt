import type { TitleStatus } from "./types.js";

/**
 * Approximate new-price anchors (USD) for a transparent depreciation sketch.
 * This is not Kelley Blue Book, NADA, or any paid guide.
 */
const BASE: Record<string, number> = {
  "honda accord": 28000,
  "honda civic": 24000,
  "honda cr-v": 30000,
  "toyota camry": 27000,
  "toyota camry hybrid": 30000,
  "toyota corolla": 22000,
  "toyota prius": 27000,
  "toyota prius prime": 30000,
  "toyota rav4": 30000,
  "toyota tacoma": 34000,
  "hyundai elantra": 21000,
  "kia forte": 20000,
  "ford f-150": 40000,
  "chevrolet silverado": 40000,
  "subaru outback": 30000,
};

const STRONG_RETENTION = new Set(["toyota tacoma", "toyota rav4", "honda cr-v"]);

export interface ValueInput {
  year: number;
  make: string;
  model: string;
  miles?: number;
  titleStatus: TitleStatus;
  condition?: "fair" | "good" | "excellent";
  asOfYear: number;
}

export interface ValueEstimate {
  supported: boolean;
  low: number;
  mid: number;
  high: number;
  method: string;
  mode: "model";
  notes: string[];
}

const round50 = (n: number) => Math.round(n / 50) * 50;

export function estimatePrivateParty(v: ValueInput): ValueEstimate {
  const key = (v.make + " " + v.model).toLowerCase().replace(/\s+/g, " ").trim();
  const base = BASE[key];
  const notes: string[] = [];
  if (!base) {
    return {
      supported: false, low: 0, mid: 0, high: 0, mode: "model", method: "No model anchor",
      notes: ["DealDesk has no depreciation anchor for this make and model. Use local comps. This is not a Kelley Blue Book value."],
    };
  }
  const age = Math.max(0, v.asOfYear - v.year);
  const rate = STRONG_RETENTION.has(key) ? 0.92 : 0.86;
  let value = base * Math.max(Math.pow(rate, age), 0.12);
  if (v.miles !== undefined) {
    const expected = Math.max(age, 1) * 12000;
    const adj = Math.min(1.15, Math.max(0.7, 1 - ((v.miles - expected) / 10000) * 0.012));
    value *= adj;
    notes.push("Mileage " + v.miles.toLocaleString("en-US") + " vs about " + expected.toLocaleString("en-US") + " typical for the age.");
  }
  const cond = { fair: 0.9, good: 1, excellent: 1.08 }[v.condition ?? "good"];
  value *= cond;
  const titleFactor: Record<TitleStatus, number> = { clean: 1, rebuilt: 0.7, salvage: 0.5, unknown: 0.85, none: 0.6 };
  value *= titleFactor[v.titleStatus];
  if (v.titleStatus !== "clean") notes.push("Title status " + v.titleStatus + " changes the sketch.");
  const mid = round50(value);
  return {
    supported: true, low: round50(mid * 0.9), mid, high: round50(mid * 1.1), mode: "model",
    method: "DealDesk depreciation sketch (age, miles, condition, title). Not Kelley Blue Book data.",
    notes,
  };
}

/** Deep link to KBB's own pages. DealDesk does not retrieve a KBB price. */
export function kbbLink(v: { year: number; make: string; model: string; miles?: number }, zip = "84101"): string {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const q = new URLSearchParams({ intent: "buy-used", pricetype: "private-party", zipcode: zip, condition: "good" });
  if (v.miles !== undefined) q.set("mileage", String(v.miles));
  return "https://www.kbb.com/" + slug(v.make) + "/" + slug(v.model) + "/" + v.year + "/?" + q.toString();
}

export function priceVerdict(price: number | undefined, est: ValueEstimate): { tone: "good" | "fair" | "high" | "suspicious" | "unknown"; text: string } {
  if (price === undefined || !est.supported) return { tone: "unknown", text: "No estimate" };
  if (price < est.mid * 0.6) return { tone: "suspicious", text: "Far under the sketch. Treat it as bait until you have seen the vehicle and the title." };
  if (price <= est.low) return { tone: "good", text: "Under the sketch range" };
  if (price <= est.high) return { tone: "fair", text: "Inside the sketch range" };
  return { tone: "high", text: "Over the sketch range. There may be room to negotiate." };
}
