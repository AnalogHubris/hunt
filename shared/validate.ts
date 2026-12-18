import type { Channel, DataLabel, HuntQuery, Photo, TitleStatus, Vehicle } from "./types.js";

export class InputError extends Error {}

const TITLE = ["clean", "rebuilt", "salvage", "unknown", "none"] as const;

function text(v: unknown, label: string, max: number, min = 1): string {
  if (typeof v !== "string") throw new InputError(label + " is required");
  const s = v.trim();
  if (s.length < min) throw new InputError(label + " is required");
  if (s.length > max) throw new InputError(label + " is too long");
  return s;
}

function optionalText(v: unknown, label: string, max: number): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  return text(v, label, max);
}

export function parseEmail(v: unknown): string {
  const s = text(v, "Email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new InputError("Enter a valid email address");
  return s;
}

export function parsePassword(v: unknown): string {
  if (typeof v !== "string" || v.length < 10) throw new InputError("Password must be at least 10 characters");
  if (v.length > 200) throw new InputError("Password is too long");
  return v;
}

export function parseDisplayName(v: unknown): string {
  return text(v, "Name", 40);
}

export const FEEDBACK_KINDS = ["feature", "bug", "general"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export interface FeedbackInput {
  kind: FeedbackKind;
  note: string;
  contact?: string;
}

export function parseFeedback(body: Record<string, unknown>): FeedbackInput {
  const kind = body.kind;
  if (typeof kind !== "string" || !FEEDBACK_KINDS.includes(kind as FeedbackKind)) throw new InputError("Choose a feedback type");
  return {
    kind: kind as FeedbackKind,
    note: text(body.note, "Note", 2000),
    contact: optionalText(body.contact, "Contact", 120),
  };
}

export function parseMoney(v: unknown, label: string): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 10_000_000) throw new InputError(label + " must be a whole dollar amount from 1 to 10,000,000");
  return v;
}

export function parseOptionalMoney(v: unknown, label: string): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  return parseMoney(v, label);
}

function lines(v: unknown, label: string, maxItems: number): string[] {
  if (typeof v !== "string" && !Array.isArray(v)) throw new InputError(label + " is required");
  const raw = Array.isArray(v) ? v : v.split("\n");
  const out = raw.map((x) => (typeof x === "string" ? x.trim() : "")).filter(Boolean);
  if (!out.length) throw new InputError(label + " needs at least one line");
  if (out.length > maxItems) throw new InputError(label + " has too many lines");
  if (out.some((x) => x.length > 120)) throw new InputError(label + " has a line that is too long");
  return out;
}

function optionalLines(v: unknown, label: string): string[] {
  if (v === undefined || v === null || v === "") return [];
  if (typeof v === "string" && !v.trim()) return [];
  try { return lines(v, label, 12); } catch (e) {
    if (e instanceof InputError && /at least one/.test(e.message)) return [];
    throw e;
  }
}

export function parseHttpUrl(v: unknown): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string") throw new InputError("Link must be a URL");
  const s = v.trim();
  if (s.length > 500) throw new InputError("Link is too long");
  let url: URL;
  try { url = new URL(s); } catch { throw new InputError("Link must be an http or https URL"); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new InputError("Link must be an http or https URL");
  if (url.username || url.password) throw new InputError("Link cannot include a password");
  return url.toString();
}

export function parseVehicle(v: unknown): Vehicle | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "object") throw new InputError("Vehicle details are invalid");
  const o = v as Record<string, unknown>;
  const hasAny = ["year", "make", "model", "vin", "miles", "trim"].some((k) => o[k] !== undefined && o[k] !== "");
  if (!hasAny) return undefined;
  const year = o.year;
  const now = new Date().getFullYear();
  if (typeof year !== "number" || !Number.isInteger(year) || year < 1900 || year > now + 1) throw new InputError("Year must be between 1900 and next year");
  const make = text(o.make, "Make", 40);
  const model = text(o.model, "Model", 40);
  const titleStatus = (o.titleStatus ?? "unknown") as string;
  if (!TITLE.includes(titleStatus as TitleStatus)) throw new InputError("Title status is invalid");
  let miles: number | undefined;
  if (o.miles !== undefined && o.miles !== "") {
    if (typeof o.miles !== "number" || !Number.isInteger(o.miles) || o.miles < 0 || o.miles > 2_000_000) throw new InputError("Miles must be a whole number");
    miles = o.miles;
  }
  let vin: string | undefined;
  if (o.vin !== undefined && o.vin !== "") {
    if (typeof o.vin !== "string") throw new InputError("VIN is invalid");
    vin = o.vin.toUpperCase().replace(/[\s-]/g, "");
    if (vin.length > 17) throw new InputError("VIN is too long");
  }
  return {
    year, make, model, titleStatus: titleStatus as TitleStatus, miles, vin,
    trim: optionalText(o.trim, "Trim", 40),
    drivetrain: optionalText(o.drivetrain, "Drivetrain", 40),
    engine: optionalText(o.engine, "Engine", 40),
    transmission: optionalText(o.transmission, "Transmission", 40),
    ohv: o.ohv === true,
  };
}

function photosFrom(v: unknown, title: string): Photo[] {
  if (v === undefined || v === null || v === "") return [];
  const list = Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : null;
  if (!list) throw new InputError("Photos must be a list of https links");
  const photos: Photo[] = [];
  for (const item of list) {
    const src = typeof item === "string" ? item : (item as { src?: string })?.src;
    if (!src || !String(src).trim()) continue;
    const url = parseHttpUrl(src);
    if (!url || !url.startsWith("https:")) throw new InputError("Photo links must be https");
    photos.push({ src: url, alt: title, placeholder: false });
    if (photos.length > 6) throw new InputError("Use at most 6 photos");
  }
  return photos;
}

export interface HuntInput {
  title: string;
  criteria: string[];
  ceiling: number;
  radius: string;
  forWho: string;
  query: HuntQuery;
}

function wordList(value: unknown, label: string): string[] {
  if (value === undefined || value === null || value === "") return [];
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : null;
  if (!raw) throw new InputError(label + " is invalid");
  const out = raw.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
  if (out.length > 8) throw new InputError(label + " has too many entries");
  if (out.some((item) => item.length > 40)) throw new InputError(label + " has an entry that is too long");
  return out;
}

export function parseHuntQuery(body: Record<string, unknown>, ceiling: number): HuntQuery {
  const minPrice = body.minPrice === undefined || body.minPrice === null || body.minPrice === ""
    ? undefined
    : parseMoney(body.minPrice, "Min price");
  if (minPrice !== undefined && minPrice > ceiling) throw new InputError("Min price cannot be above the max price");
  return {
    keywords: optionalText(body.keywords, "Keywords", 200) ?? "",
    minPrice,
    categories: wordList(body.categories, "Categories"),
    sources: wordList(body.sources, "Sources"),
    active: body.active !== false && body.active !== "false",
  };
}

export function parseHunt(body: Record<string, unknown>): HuntInput {
  const ceiling = parseMoney(body.ceiling, "Private ceiling");
  return {
    title: text(body.title, "Title", 140),
    criteria: lines(body.criteria, "What you want", 12),
    ceiling,
    radius: text(body.radius, "Radius", 120),
    forWho: optionalText(body.forWho, "Note", 80) ?? "",
    query: parseHuntQuery(body, ceiling),
  };
}

export interface ListingInput {
  title: string;
  ask: number;
  floor: number;
  condition: string;
  description: string;
  highlights: string[];
  includes: string[];
  location: string;
  vehicle?: Vehicle;
  photos: Photo[];
  published: boolean;
  sellOn: Array<"local" | "ebay">;
}

export function parseListing(body: Record<string, unknown>): ListingInput {
  const title = text(body.title, "Title", 140);
  const ask = parseMoney(body.ask, "Asking price");
  const floor = parseMoney(body.floor, "Private floor");
  if (floor > ask) throw new InputError("Private floor cannot be above the asking price");
  return {
    title, ask, floor,
    condition: text(body.condition, "Condition", 160),
    description: text(body.description, "Description", 4000),
    highlights: optionalLines(body.highlights, "Highlights"),
    includes: optionalLines(body.includes, "Includes"),
    location: text(body.location, "Location", 120),
    vehicle: parseVehicle(body.vehicle),
    photos: photosFrom(body.photos, title),
    published: body.published === true,
    sellOn: parseSellOn(body.sellOn),
  };
}

function parseSellOn(value: unknown): Array<"local" | "ebay"> {
  if (value === undefined || value === null || value === "") return [];
  if (!Array.isArray(value)) throw new InputError("Sell channels are invalid");
  const out: Array<"local" | "ebay"> = [];
  for (const item of value) {
    if (item === "local" || item === "ebay") out.push(item);
    else throw new InputError("Sell channels must be local or ebay");
  }
  return [...new Set(out)];
}

export interface CardInput {
  title: string;
  price?: number;
  location?: string;
  source: string;
  sourceUrl?: string;
  summary: string;
  vehicle?: Vehicle;
  photos: Photo[];
  label: DataLabel;
}

export function parseCard(body: Record<string, unknown>): CardInput {
  const title = text(body.title, "Title", 140);
  return {
    title,
    price: parseOptionalMoney(body.price, "Price"),
    location: optionalText(body.location, "Location", 120),
    source: text(body.source, "Source", 80),
    sourceUrl: parseHttpUrl(body.sourceUrl),
    summary: text(body.summary, "Notes", 4000),
    vehicle: parseVehicle(body.vehicle),
    photos: photosFrom(body.photos, title),
    label: "pasted",
  };
}

export function parseChannel(body: Record<string, unknown>, now: string): Channel {
  const status = body.status === "posted" ? "posted" : body.status === "not posted" ? "not posted" : null;
  if (!status) throw new InputError("Channel status must be posted or not posted");
  return {
    platform: text(body.platform, "Platform", 40),
    status,
    url: parseHttpUrl(body.url),
    note: optionalText(body.note, "Note", 200),
    updatedAt: now,
  };
}
