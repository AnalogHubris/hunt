import type { TitleStatus } from "./types.js";
import { decodeModelYears, decodeWmi, validateVin } from "./vin.js";

export type ProviderMode = "live" | "demo" | "not-configured";

export interface ProviderResult {
  id: "nicb" | "recalls" | "title";
  name: string;
  mode: ProviderMode;
  status: "clear" | "flag" | "unknown";
  findings: string[];
  checkedAt?: string;
}

export interface TrustContext {
  claimedYear?: number;
  titleStatus?: TitleStatus;
  price?: number;
  estimateMid?: number;
  vinInAd?: boolean;
  text?: string;
}

export interface TrustReport {
  vin: string;
  valid: boolean;
  checkDigitOk: boolean;
  errors: string[];
  decodedYears: number[];
  manufacturer?: string;
  providers: ProviderResult[];
  redFlags: string[];
  verdict: "walk" | "caution" | "proceed";
  demoBanner?: string;
}

export interface TrustConfig {
  nhtsaLive?: boolean;
  fetchFn?: typeof fetch;
  now?: () => Date;
}

/**
 * Check-digit-valid VIN used only to show how red flags render.
 * Every provider result for it is simulated. It is not a vehicle DealDesk has researched.
 */
export const DEMO_FLAG_VIN = "1HUNT82680A004352";

const DEMO_FLAGGED: ProviderResult[] = [
  { id: "nicb", name: "NICB VINCheck (theft / total loss)", mode: "demo", status: "flag", findings: ["Simulated example: a total-loss record. Not a lookup of a real vehicle."] },
  { id: "recalls", name: "NHTSA recalls", mode: "demo", status: "flag", findings: ["Simulated example: an open recall. Not a live NHTSA result."] },
  { id: "title", name: "Title brands", mode: "demo", status: "flag", findings: ["Simulated example: a salvage brand. Not an NMVTIS report."] },
];

export function localRedFlags(ctx: TrustContext, vinErrors: string[] = []): string[] {
  const redFlags = [...vinErrors];
  if (ctx.vinInAd === false) redFlags.push("No VIN in what you pasted. Ask for it before you travel.");
  if (ctx.titleStatus === "salvage" || ctx.titleStatus === "rebuilt") redFlags.push((ctx.titleStatus === "salvage" ? "Salvage" : "Rebuilt") + " title disclosed.");
  if (ctx.price && ctx.estimateMid && ctx.price < ctx.estimateMid * 0.6) redFlags.push("Price is far under the value sketch. Classic bait pattern.");
  if (ctx.text && /deposit|shipping|shipper|gift card|wire|cashier'?s? check|money order|out of town|out of the country|my cousin|courier/i.test(ctx.text)) {
    redFlags.push("Deposit, shipping, or out-of-town language. Do not pay before you see the vehicle and the title.");
  }
  return redFlags;
}

async function liveRecalls(vin: string, cfg: TrustConfig): Promise<ProviderResult> {
  const f = cfg.fetchFn ?? fetch;
  const checkedAt = (cfg.now ?? (() => new Date()))().toISOString();
  try {
    const dec = await f("https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/" + encodeURIComponent(vin) + "?format=json");
    if (!dec.ok) throw new Error("vPIC HTTP " + dec.status);
    const dj = (await dec.json()) as { Results?: { Make?: string; Model?: string; ModelYear?: string }[] };
    const r0 = dj.Results?.[0];
    if (!r0?.Make || !r0.Model || !r0.ModelYear) {
      return { id: "recalls", name: "NHTSA recalls", mode: "live", status: "unknown", checkedAt, findings: ["NHTSA decoded this VIN without a make, model, and year, so no campaign list was requested."] };
    }
    const rec = await f("https://api.nhtsa.gov/recalls/recallsByVehicle?make=" + encodeURIComponent(r0.Make) + "&model=" + encodeURIComponent(r0.Model) + "&modelYear=" + encodeURIComponent(r0.ModelYear));
    if (!rec.ok) throw new Error("recalls HTTP " + rec.status);
    const rj = (await rec.json()) as { results?: { NHTSACampaignNumber?: string; Component?: string }[] };
    const list = rj.results ?? [];
    return {
      id: "recalls", name: "NHTSA recalls (campaigns for this make, model, and year)", mode: "live",
      status: list.length ? "flag" : "clear", checkedAt,
      findings: list.length
        ? list.slice(0, 8).map((x) => (x.NHTSACampaignNumber ?? "Campaign") + ": " + (x.Component ?? "component") + ". Confirm the VIN range with a dealer.")
        : ["No campaigns returned for this make, model, and year."],
    };
  } catch (e) {
    return { id: "recalls", name: "NHTSA recalls", mode: "live", status: "unknown", checkedAt, findings: ["Live NHTSA lookup failed: " + (e instanceof Error ? e.message : String(e))] };
  }
}

export async function runTrustCheck(rawVin: string, ctx: TrustContext = {}, cfg: TrustConfig = {}): Promise<TrustReport> {
  const v = validateVin(rawVin);
  const decodedYears = v.vin.length === 17 ? decodeModelYears(v.vin) : [];
  const manufacturer = v.vin.length >= 3 ? decodeWmi(v.vin) : undefined;
  const yearMismatch = ctx.claimedYear && decodedYears.length && !decodedYears.includes(ctx.claimedYear)
    ? "Claimed year " + ctx.claimedYear + " does not match the VIN year code (" + decodedYears.join(" or ") + ")."
    : "";
  let providers: ProviderResult[];
  let demoBanner: string | undefined;
  if (v.vin === DEMO_FLAG_VIN) {
    providers = DEMO_FLAGGED;
    demoBanner = "Demo VIN. Every provider line below is simulated so you can see how a flag looks. Nothing was looked up.";
  } else if (cfg.nhtsaLive && v.valid) {
    const recalls = await liveRecalls(v.vin, cfg);
    providers = [
      { id: "nicb", name: "NICB VINCheck (theft / total loss)", mode: "not-configured", status: "unknown", findings: ["NICB has no public API. Run VINCheck yourself at nicb.org/vincheck and keep the result with your notes."] },
      recalls,
      { id: "title", name: "Title brands (NMVTIS)", mode: "not-configured", status: "unknown", findings: ["DealDesk does not buy NMVTIS reports. Read the paper title for salvage, rebuilt, flood, and liens."] },
    ];
  } else {
    providers = [
      { id: "nicb", name: "NICB VINCheck (theft / total loss)", mode: "not-configured", status: "unknown", findings: ["NICB has no public API. Run VINCheck yourself at nicb.org/vincheck."] },
      { id: "recalls", name: "NHTSA recalls", mode: "not-configured", status: "unknown", findings: [v.valid ? "Live NHTSA lookup is off. Set HUNT_LIVE_NHTSA=1 to query the public API." : "Fix the VIN before a recall lookup."] },
      { id: "title", name: "Title brands (NMVTIS)", mode: "not-configured", status: "unknown", findings: ["No title-brand service is connected. Read the paper title."] },
    ];
  }
  const redFlags = localRedFlags({ ...ctx, text: [ctx.text, yearMismatch].filter(Boolean).join(" ") }, v.errors);
  if (yearMismatch) redFlags.push(yearMismatch);
  for (const p of providers) if (p.status === "flag") redFlags.push(p.name + ": " + p.findings[0]);
  const hard = !v.valid || ctx.titleStatus === "salvage" || providers.some((p) => p.status === "flag" && p.id !== "recalls");
  const verdict = hard || redFlags.some((f) => /bait|Deposit/.test(f)) ? "walk"
    : redFlags.length || providers.some((p) => p.status === "unknown") ? "caution"
    : "proceed";
  return { vin: v.vin, valid: v.valid, checkDigitOk: v.checkDigitOk, errors: v.errors, decodedYears, manufacturer, providers, redFlags, verdict, demoBanner };
}
