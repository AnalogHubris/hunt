export type Side = "buy" | "sell";

export type StageId = "brainstorm" | "shortlist" | "screened" | "negotiate" | "approval" | "close";

/** How a record got here. Hunt never pretends a pasted or sample card was fetched live. */
export type DataLabel = "owner" | "sample" | "pasted" | "inquiry";

export type TitleStatus = "clean" | "rebuilt" | "salvage" | "unknown" | "none";

export interface Photo {
  src: string;
  alt: string;
  placeholder: boolean;
}

export interface Vehicle {
  year: number;
  make: string;
  model: string;
  trim?: string;
  miles?: number;
  vin?: string;
  titleStatus: TitleStatus;
  drivetrain?: string;
  engine?: string;
  transmission?: string;
  /** Off-highway vehicle: Utah OHV decal instead of plates. */
  ohv?: boolean;
}

export interface Channel {
  platform: string;
  status: "posted" | "not posted";
  url?: string;
  note?: string;
  updatedAt: string;
}

export interface Comm {
  id: string;
  from: string;
  channel: string;
  at: string;
  text: string;
  screen: "legit" | "lowball" | "scam" | "question";
  reason: string;
  label: DataLabel;
}

/** A card in the one-at-a-time feed: a buy candidate or a sell lead. */
export interface FeedCard {
  id: string;
  kind: "candidate" | "lead";
  title: string;
  price?: number;
  location?: string;
  /** Human-readable origin. Always shown on the card. */
  source: string;
  sourceUrl?: string;
  /** One sentence on how Hunt got this card. Always shown. */
  sourceDetail: string;
  postedAt?: string;
  photos: Photo[];
  vehicle?: Vehicle;
  summary: string;
  flags: string[];
  stage: StageId;
  decision: "new" | "chase" | "pass" | "bought" | "sold";
  label: DataLabel;
  labelNote?: string;
  comms: Comm[];
  deletedAt?: string | null;
}

export interface ValueSnapshot {
  low: number;
  mid: number;
  high: number;
  source: string;
  asOf: string;
  note?: string;
}

export interface ApprovalRequest {
  id: string;
  cardId?: string;
  action: string;
  amount?: number;
  createdAt: string;
  status: "pending" | "approved" | "declined";
  decidedAt?: string;
}

/** Private search settings. minPrice stays off the export and the share page. */
export interface HuntQuery {
  keywords: string;
  minPrice?: number;
  categories: string[];
  sources: string[];
  active: boolean;
}

export interface Hunt {
  id: string;
  side: "buy";
  title: string;
  /** Private. Never exported or shown on a share page. */
  forWho: string;
  criteria: string[];
  /** Private max the owner will pay. Never exported or shown publicly. */
  ceiling: number;
  radius: string;
  query?: HuntQuery;
  stage: StageId;
  createdAt: string;
  updatedAt: string;
  label: DataLabel;
  labelNote?: string;
  cards: FeedCard[];
  approvals: ApprovalRequest[];
  timeline: TimelineEvent[];
}

export interface Listing {
  id: string;
  side: "sell";
  title: string;
  ask: number;
  /** Private lowest the owner will take. Never exported or shown publicly. */
  floor: number;
  condition: string;
  description: string;
  highlights: string[];
  includes: string[];
  location: string;
  vehicle?: Vehicle;
  photos: Photo[];
  channels: Channel[];
  stage: StageId;
  createdAt: string;
  updatedAt: string;
  label: DataLabel;
  labelNote?: string;
  published: boolean;
  cards: FeedCard[];
  approvals: ApprovalRequest[];
  timeline: TimelineEvent[];
  valueSnapshots: ValueSnapshot[];
}

export interface TimelineEvent {
  at: string;
  text: string;
}

export type Deal = Hunt | Listing;

export interface Note {
  id: string;
  at: string;
  dealId: string;
  cardId?: string;
  text: string;
  delivery: "queued-local";
}

export interface AppState {
  version: 1;
  hunts: Hunt[];
  listings: Listing[];
  notes: Note[];
}

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}
