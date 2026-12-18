import type { Deal, FeedCard, Listing } from "./types.js";

export const LISTING_FORMAT = "open-listing/v1";

export interface OpenListing {
  format: typeof LISTING_FORMAT;
  id: string;
  kind: "for-sale" | "wanted";
  title: string;
  price?: { amount: number; currency: "USD"; negotiable: boolean };
  condition?: string;
  description: string;
  highlights: string[];
  includes: string[];
  location?: string;
  item?: {
    category: "vehicle" | "ohv" | "general";
    year?: number;
    make?: string;
    model?: string;
    trim?: string;
    miles?: number;
    vin?: string;
    titleStatus?: string;
  };
  photos: { url: string; alt: string; placeholder: boolean }[];
  channels: { platform: string; url?: string; status: string }[];
  agent: { contact: string; policy: string[]; acceptsOffersVia: string };
  updatedAt: string;
}

export const POLICY = [
  "DealDesk answers from the facts on this listing. It does not invent details.",
  "Price and meetup are agreed by the person who owns the listing, never by the software.",
  "No shipping, deposits, overpayment, or third-party pickup.",
  "Phone number and street address are not on this page.",
];

function photos(list: { src: string; alt: string; placeholder: boolean }[], baseUrl: string) {
  return list.map((p) => ({
    url: p.src.startsWith("data:") || p.src.startsWith("http://") || p.src.startsWith("https://") ? p.src : baseUrl + p.src,
    alt: p.alt,
    placeholder: p.placeholder,
  }));
}

function item(v: Listing["vehicle"] | FeedCard["vehicle"]) {
  if (!v) return undefined;
  return {
    category: v.ohv ? "ohv" as const : "vehicle" as const,
    year: v.year, make: v.make, model: v.model, trim: v.trim, miles: v.miles, vin: v.vin, titleStatus: v.titleStatus,
  };
}

/** Public listing. Floor, ceiling, notes, and inquiries are omitted on purpose. */
export function toOpenListing(l: Listing, baseUrl: string): OpenListing {
  return {
    format: LISTING_FORMAT,
    id: l.id,
    kind: "for-sale",
    title: l.title,
    price: { amount: l.ask, currency: "USD", negotiable: true },
    condition: l.condition,
    description: l.description,
    highlights: l.highlights,
    includes: l.includes,
    location: l.location,
    item: item(l.vehicle),
    photos: photos(l.photos, baseUrl),
    channels: l.channels.filter((c) => c.status === "posted").map((c) => ({ platform: c.platform, url: c.url, status: c.status })),
    agent: { contact: baseUrl + "/api/agent/inquiry", policy: POLICY, acceptsOffersVia: "POST " + baseUrl + "/api/agent/inquiry" },
    updatedAt: l.updatedAt,
  };
}

export function cardToOpenListing(c: FeedCard, baseUrl: string): OpenListing {
  return {
    format: LISTING_FORMAT,
    id: c.id,
    kind: "for-sale",
    title: c.title,
    price: c.price !== undefined ? { amount: c.price, currency: "USD", negotiable: true } : undefined,
    description: c.summary,
    highlights: [],
    includes: [],
    location: c.location,
    item: item(c.vehicle),
    photos: photos(c.photos, baseUrl),
    channels: [{ platform: c.source, url: c.sourceUrl, status: "observed" }],
    agent: { contact: baseUrl + "/api/agent/inquiry", policy: POLICY, acceptsOffersVia: "n/a (a candidate you are considering, not a DealDesk listing)" },
    updatedAt: c.postedAt ?? new Date(0).toISOString(),
  };
}

export function validateOpenListing(x: unknown): string[] {
  const errs: string[] = [];
  if (typeof x !== "object" || x === null) return ["listing must be an object"];
  const o = x as Record<string, unknown>;
  if (o.format !== LISTING_FORMAT) errs.push("format must be " + LISTING_FORMAT);
  for (const k of ["id", "title", "description", "updatedAt"]) if (typeof o[k] !== "string" || !(o[k] as string).length) errs.push(k + " must be a non-empty string");
  if (o.kind !== "for-sale" && o.kind !== "wanted") errs.push("kind must be for-sale or wanted");
  if (o.price !== undefined) {
    const p = o.price as Record<string, unknown>;
    if (!p || typeof p.amount !== "number" || p.amount < 0) errs.push("price.amount must be a non-negative number");
    if (p?.currency !== "USD") errs.push("price.currency must be USD");
  }
  if (!Array.isArray(o.photos)) errs.push("photos must be an array");
  const a = o.agent as Record<string, unknown> | undefined;
  if (!a || typeof a.contact !== "string" || !Array.isArray(a.policy)) errs.push("agent.contact and agent.policy are required");
  for (const forbidden of ["floor", "ceiling", "forWho", "ownerNotes", "comms", "notes"]) if (forbidden in o) errs.push("private field leaked: " + forbidden);
  return errs;
}

export const LISTING_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://hunt.local/schema/open-listing-v1.json",
  title: "Open listing (open-listing/v1)",
  description: "A portable classifieds listing. Private negotiation bounds are not part of this format.",
  type: "object",
  additionalProperties: false,
  required: ["format", "id", "kind", "title", "description", "highlights", "includes", "photos", "channels", "agent", "updatedAt"],
  properties: {
    format: { const: LISTING_FORMAT },
    id: { type: "string", minLength: 1 },
    kind: { enum: ["for-sale", "wanted"] },
    title: { type: "string", minLength: 1 },
    price: {
      type: "object",
      additionalProperties: false,
      required: ["amount", "currency", "negotiable"],
      properties: {
        amount: { type: "number", minimum: 0 },
        currency: { const: "USD" },
        negotiable: { type: "boolean" },
      },
    },
    condition: { type: "string" },
    description: { type: "string" },
    highlights: { type: "array", items: { type: "string" } },
    includes: { type: "array", items: { type: "string" } },
    location: { type: "string" },
    item: { type: "object" },
    photos: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["url", "alt", "placeholder"],
        properties: { url: { type: "string" }, alt: { type: "string" }, placeholder: { type: "boolean" } },
      },
    },
    channels: { type: "array" },
    agent: {
      type: "object",
      additionalProperties: false,
      required: ["contact", "policy", "acceptsOffersVia"],
      properties: {
        contact: { type: "string" },
        policy: { type: "array", items: { type: "string" } },
        acceptsOffersVia: { type: "string" },
      },
    },
    updatedAt: { type: "string" },
  },
} as const;

export function dealCards(d: Deal): FeedCard[] {
  return d.cards.filter((c) => !c.deletedAt);
}
