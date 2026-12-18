import { cardToOpenListing, toOpenListing, type OpenListing } from "./listingFormat.js";
import type { AppState, FeedCard, Hunt, StageId, Vehicle } from "./types.js";

export const EXPORT_FORMAT = "hunt-account-export/v1";

export interface ExportedCard {
  id: string;
  title: string;
  price?: number;
  location?: string;
  source: string;
  sourceUrl?: string;
  sourceDetail: string;
  summary: string;
  postedAt?: string;
  label: FeedCard["label"];
  stage: FeedCard["stage"];
  decision: FeedCard["decision"];
  flags: string[];
  vehicle?: Vehicle;
  listing: OpenListing;
}

export interface ExportedHunt {
  id: string;
  title: string;
  criteria: string[];
  radius: string;
  stage: StageId;
  label: Hunt["label"];
  labelNote?: string;
  createdAt: string;
  updatedAt: string;
  cards: ExportedCard[];
}

export interface AccountExport {
  format: typeof EXPORT_FORMAT;
  exportedAt: string;
  note: string;
  omitted: ["ceiling", "floor", "forWho", "notes", "approvals", "comms"];
  hunts: ExportedHunt[];
  listings: OpenListing[];
}

const PRIVATE_KEYS = new Set(["floor", "ceiling", "minPrice", "forWho", "passwordHash", "recoveryHash", "recoveryCode", "notes", "comms", "approvals"]);

/** Keys that must never appear in a share page, listing.json, or account export. */
export function findPrivateKeys(value: unknown, path = ""): string[] {
  const found: string[] = [];
  walk(value, path, found);
  return found;
}

function walk(value: unknown, path: string, found: string[]) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((v, i) => walk(v, path + "[" + i + "]", found));
    return;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (PRIVATE_KEYS.has(k)) found.push((path ? path + "." : "") + k);
    else walk(v, path ? path + "." + k : k, found);
  }
}

export function toAccountExport(state: AppState, baseUrl: string, exportedAt: string): AccountExport {
  return {
    format: EXPORT_FORMAT,
    exportedAt,
    note: "Private negotiation bounds (ceiling and floor), the private note about who a hunt is for, inquiries, and your notes are left out on purpose. They stay in your account.",
    omitted: ["ceiling", "floor", "forWho", "notes", "approvals", "comms"],
    hunts: state.hunts.map((h) => ({
      id: h.id,
      title: h.title,
      criteria: h.criteria,
      radius: h.radius,
      stage: h.stage,
      label: h.label,
      labelNote: h.labelNote,
      createdAt: h.createdAt,
      updatedAt: h.updatedAt,
      cards: h.cards.filter((c) => !c.deletedAt).map((c) => ({
        id: c.id,
        title: c.title,
        price: c.price,
        location: c.location,
        source: c.source,
        sourceUrl: c.sourceUrl,
        sourceDetail: c.sourceDetail,
        summary: c.summary,
        postedAt: c.postedAt,
        label: c.label,
        stage: c.stage,
        decision: c.decision,
        flags: c.flags,
        vehicle: c.vehicle,
        listing: cardToOpenListing(c, baseUrl),
      })),
    })),
    listings: state.listings.map((l) => toOpenListing(l, baseUrl)),
  };
}
