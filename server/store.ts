import { findPrivateKeys, toAccountExport, type AccountExport } from "../shared/export.js";
import { toOpenListing, type OpenListing } from "../shared/listingFormat.js";
import type { FeedbackKind } from "../shared/validate.js";
import type { AppState, ApprovalRequest, Channel, Deal, FeedCard, Hunt, HuntQuery, Listing, Note, TimelineEvent, Vehicle } from "../shared/types.js";
import type { Db, QueryFn, Row } from "./db.js";
import { rid } from "./ids.js";

export class ConflictError extends Error {}

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  recoveryHash: string;
  displayName: string;
  createdAt: string;
}

function str(row: Row, key: string): string {
  return row[key] == null ? "" : String(row[key]);
}

function num(row: Row, key: string): number {
  return Number(row[key]);
}

function json<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "string") return JSON.parse(value) as T;
  return value as T;
}

function isUnique(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String((error as { code: unknown }).code) : "";
  const message = error instanceof Error ? error.message : "";
  return code === "23505" || /duplicate key|unique constraint/i.test(message);
}

function mapUser(row: Row): UserRecord {
  return {
    id: str(row, "id"),
    email: str(row, "email"),
    passwordHash: str(row, "password_hash"),
    recoveryHash: str(row, "recovery_hash"),
    displayName: str(row, "display_name"),
    createdAt: str(row, "created_at"),
  };
}

function mapCard(row: Row): FeedCard {
  const card = json<FeedCard>(row.payload, {} as FeedCard);
  card.deletedAt = row.deleted_at == null ? null : String(row.deleted_at);
  return card;
}

function mapApproval(row: Row): ApprovalRequest {
  return {
    id: str(row, "id"),
    cardId: row.card_id == null ? undefined : String(row.card_id),
    action: str(row, "action"),
    amount: row.amount == null ? undefined : num(row, "amount"),
    createdAt: str(row, "created_at"),
    status: str(row, "status") as ApprovalRequest["status"],
    decidedAt: row.decided_at == null ? undefined : String(row.decided_at),
  };
}

function mapTimeline(row: Row): TimelineEvent {
  return { at: str(row, "at"), text: str(row, "text") };
}

function mapNote(row: Row): Note {
  return {
    id: str(row, "id"),
    at: str(row, "at"),
    dealId: str(row, "deal_id"),
    cardId: row.card_id == null ? undefined : String(row.card_id),
    text: str(row, "text"),
    delivery: "queued-local",
  };
}

function huntQuery(value: unknown): HuntQuery {
  const raw = json<Partial<HuntQuery>>(value, {});
  return {
    keywords: typeof raw.keywords === "string" ? raw.keywords : "",
    minPrice: typeof raw.minPrice === "number" ? raw.minPrice : undefined,
    categories: Array.isArray(raw.categories) ? raw.categories.filter((item): item is string => typeof item === "string") : [],
    sources: Array.isArray(raw.sources) ? raw.sources.filter((item): item is string => typeof item === "string") : [],
    active: raw.active !== false,
  };
}

function mapHunt(row: Row, cards: FeedCard[], approvals: ApprovalRequest[], timeline: TimelineEvent[]): Hunt {
  return {
    id: str(row, "id"),
    side: "buy",
    title: str(row, "title"),
    forWho: str(row, "for_who"),
    criteria: json<string[]>(row.criteria, []),
    ceiling: num(row, "ceiling"),
    radius: str(row, "radius"),
    query: huntQuery(row.query),
    stage: str(row, "stage") as Hunt["stage"],
    createdAt: str(row, "created_at"),
    updatedAt: str(row, "updated_at"),
    label: str(row, "label") as Hunt["label"],
    labelNote: row.label_note == null ? undefined : String(row.label_note),
    cards,
    approvals,
    timeline,
  };
}

function mapListing(row: Row, cards: FeedCard[], approvals: ApprovalRequest[], timeline: TimelineEvent[]): Listing {
  return {
    id: str(row, "id"),
    side: "sell",
    title: str(row, "title"),
    ask: num(row, "ask"),
    floor: num(row, "floor"),
    condition: str(row, "condition"),
    description: str(row, "description"),
    highlights: json<string[]>(row.highlights, []),
    includes: json<string[]>(row.includes, []),
    location: str(row, "location"),
    vehicle: row.vehicle == null ? undefined : json<Vehicle>(row.vehicle, undefined as unknown as Vehicle),
    photos: json(row.photos, []),
    channels: json<Channel[]>(row.channels, []),
    stage: str(row, "stage") as Listing["stage"],
    createdAt: str(row, "created_at"),
    updatedAt: str(row, "updated_at"),
    label: str(row, "label") as Listing["label"],
    labelNote: row.label_note == null ? undefined : String(row.label_note),
    published: Number(row.published) === 1,
    cards,
    approvals,
    timeline,
    valueSnapshots: json(row.value_snapshots, []),
  };
}

export async function createUser(db: Db, user: UserRecord): Promise<void> {
  try {
    await db.query(
      `INSERT INTO users (id, email, password_hash, recovery_hash, display_name, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
      [user.id, user.email, user.passwordHash, user.recoveryHash, user.displayName, user.createdAt],
    );
  } catch (error) {
    if (isUnique(error)) throw new ConflictError("An account with that email already exists");
    throw error;
  }
}

export async function findUserByEmail(db: Db, email: string): Promise<UserRecord | undefined> {
  const rows = await db.query("SELECT * FROM users WHERE email = $1", [email]);
  return rows[0] ? mapUser(rows[0]) : undefined;
}

export async function createSession(db: Db, tokenHash: string, userId: string, expiresAt: string, now: string): Promise<void> {
  await db.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES ($1,$2,$3,$4)",
    [tokenHash, userId, expiresAt, now],
  );
}

export async function userForSession(db: Db, tokenHash: string, now: string): Promise<UserRecord | undefined> {
  const rows = await db.query(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > $2`,
    [tokenHash, now],
  );
  return rows[0] ? mapUser(rows[0]) : undefined;
}

export async function deleteSession(db: Db, tokenHash: string): Promise<void> {
  await db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
}

export async function deleteUser(db: Db, userId: string): Promise<void> {
  await db.query("DELETE FROM users WHERE id = $1", [userId]);
}

export async function setRecoveryHash(db: Db, userId: string, recoveryHash: string, passwordHash: string): Promise<void> {
  await db.query("UPDATE users SET recovery_hash = $1, password_hash = $2 WHERE id = $3", [recoveryHash, passwordHash, userId]);
}

export async function replacePassword(db: Db, userId: string, passwordHash: string): Promise<void> {
  await db.query("UPDATE users SET password_hash = $1 WHERE id = $2", [passwordHash, userId]);
}

export async function deleteUserSessions(db: Db, userId: string): Promise<void> {
  await db.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
}

async function insertCard(q: QueryFn, userId: string, dealId: string, card: FeedCard): Promise<void> {
  await q(
    "INSERT INTO cards (id, user_id, deal_id, payload, deleted_at) VALUES ($1,$2,$3,$4::jsonb,$5)",
    [card.id, userId, dealId, JSON.stringify(card), card.deletedAt ?? null],
  );
}

export async function insertHunt(db: Db, userId: string, hunt: Hunt): Promise<void> {
  await db.tx(async (q) => {
    await q(
      `INSERT INTO hunts (id, user_id, title, for_who, criteria, ceiling, radius, stage, label, label_note, query, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)`,
      [hunt.id, userId, hunt.title, hunt.forWho, JSON.stringify(hunt.criteria), hunt.ceiling, hunt.radius, hunt.stage, hunt.label, hunt.labelNote ?? null, JSON.stringify(hunt.query ?? { keywords: "", categories: [], sources: [], active: true }), hunt.createdAt, hunt.updatedAt],
    );
    for (const card of hunt.cards) await insertCard(q, userId, hunt.id, card);
    for (const event of hunt.timeline) {
      await q("INSERT INTO timeline (id, user_id, deal_id, at, text) VALUES ($1,$2,$3,$4,$5)", [rid("tl"), userId, hunt.id, event.at, event.text]);
    }
  });
}

export async function insertListing(db: Db, userId: string, listing: Listing): Promise<void> {
  await db.tx(async (q) => {
    await q(
      `INSERT INTO listings (id, user_id, title, ask, floor, condition, description, highlights, includes, location, vehicle, photos, channels, stage, label, label_note, published, value_snapshots, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,$16,$17,$18::jsonb,$19,$20)`,
      [
        listing.id, userId, listing.title, listing.ask, listing.floor, listing.condition, listing.description,
        JSON.stringify(listing.highlights), JSON.stringify(listing.includes), listing.location,
        listing.vehicle ? JSON.stringify(listing.vehicle) : null,
        JSON.stringify(listing.photos), JSON.stringify(listing.channels), listing.stage, listing.label,
        listing.labelNote ?? null, listing.published ? 1 : 0, JSON.stringify(listing.valueSnapshots),
        listing.createdAt, listing.updatedAt,
      ],
    );
    for (const card of listing.cards) await insertCard(q, userId, listing.id, card);
    for (const event of listing.timeline) {
      await q("INSERT INTO timeline (id, user_id, deal_id, at, text) VALUES ($1,$2,$3,$4,$5)", [rid("tl"), userId, listing.id, event.at, event.text]);
    }
  });
}

export async function loadState(db: Db, userId: string): Promise<AppState> {
  const [hunts, listings, cardRows, approvalRows, timelineRows, noteRows] = await Promise.all([
    db.query("SELECT * FROM hunts WHERE user_id = $1 ORDER BY created_at", [userId]),
    db.query("SELECT * FROM listings WHERE user_id = $1 ORDER BY created_at", [userId]),
    db.query("SELECT * FROM cards WHERE user_id = $1", [userId]),
    db.query("SELECT * FROM approvals WHERE user_id = $1 ORDER BY created_at", [userId]),
    db.query("SELECT * FROM timeline WHERE user_id = $1 ORDER BY at", [userId]),
    db.query("SELECT * FROM notes WHERE user_id = $1 ORDER BY at", [userId]),
  ]);
  const cards = new Map<string, FeedCard[]>();
  for (const row of cardRows) {
    const list = cards.get(str(row, "deal_id")) ?? [];
    list.push(mapCard(row));
    cards.set(str(row, "deal_id"), list);
  }
  for (const list of cards.values()) list.sort((a, b) => (b.postedAt ?? "").localeCompare(a.postedAt ?? ""));
  const approvalsBy = group(approvalRows, mapApproval);
  const timelineBy = group(timelineRows, mapTimeline);
  return {
    version: 1,
    hunts: hunts.map((row) => mapHunt(row, cards.get(str(row, "id")) ?? [], approvalsBy.get(str(row, "id")) ?? [], timelineBy.get(str(row, "id")) ?? [])),
    listings: listings.map((row) => mapListing(row, cards.get(str(row, "id")) ?? [], approvalsBy.get(str(row, "id")) ?? [], timelineBy.get(str(row, "id")) ?? [])),
    notes: noteRows.map(mapNote),
  };
}

function group<T>(rows: Row[], map: (row: Row) => T): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const id = str(row, "deal_id");
    const list = out.get(id) ?? [];
    list.push(map(row));
    out.set(id, list);
  }
  return out;
}

export async function dealForUser(db: Db, userId: string, dealId: string): Promise<Deal | undefined> {
  const hunt = await db.query("SELECT * FROM hunts WHERE id = $1 AND user_id = $2", [dealId, userId]);
  const listing = hunt[0] ? [] : await db.query("SELECT * FROM listings WHERE id = $1 AND user_id = $2", [dealId, userId]);
  const row = hunt[0] ?? listing[0];
  if (!row) return undefined;
  const [cardRows, approvalRows, timelineRows] = await Promise.all([
    db.query("SELECT * FROM cards WHERE user_id = $1 AND deal_id = $2", [userId, dealId]),
    db.query("SELECT * FROM approvals WHERE user_id = $1 AND deal_id = $2 ORDER BY created_at", [userId, dealId]),
    db.query("SELECT * FROM timeline WHERE user_id = $1 AND deal_id = $2 ORDER BY at", [userId, dealId]),
  ]);
  const cards = cardRows.map(mapCard).sort((a, b) => (b.postedAt ?? "").localeCompare(a.postedAt ?? ""));
  const approvals = approvalRows.map(mapApproval);
  const timeline = timelineRows.map(mapTimeline);
  return hunt[0] ? mapHunt(row, cards, approvals, timeline) : mapListing(row, cards, approvals, timeline);
}

export async function publishedListing(db: Db, id: string, baseUrl: string): Promise<OpenListing | undefined> {
  const rows = await db.query("SELECT * FROM listings WHERE id = $1 AND published = 1", [id]);
  if (!rows[0]) return undefined;
  const open = toOpenListing(mapListing(rows[0], [], [], []), baseUrl);
  const leaked = findPrivateKeys(open);
  if (leaked.length) throw new Error("Refusing to publish private fields");
  return open;
}

export async function addTimeline(q: QueryFn, userId: string, dealId: string, at: string, text: string): Promise<void> {
  await q("INSERT INTO timeline (id, user_id, deal_id, at, text) VALUES ($1,$2,$3,$4,$5)", [rid("tl"), userId, dealId, at, text]);
}

export async function touch(q: QueryFn, side: "buy" | "sell", userId: string, dealId: string, at: string, text?: string): Promise<void> {
  const table = side === "buy" ? "hunts" : "listings";
  await q(`UPDATE ${table} SET updated_at = $1 WHERE id = $2 AND user_id = $3`, [at, dealId, userId]);
  if (text) await addTimeline(q, userId, dealId, at, text);
}

export async function setStage(db: Db, userId: string, deal: Deal, stage: Deal["stage"], at: string): Promise<void> {
  await db.tx(async (q) => {
    const table = deal.side === "buy" ? "hunts" : "listings";
    const rows = await q(`UPDATE ${table} SET stage = $1, updated_at = $2 WHERE id = $3 AND user_id = $4 RETURNING id`, [stage, at, deal.id, userId]);
    if (!rows.length) throw new Error("missing");
    await addTimeline(q, userId, deal.id, at, "Stage moved to " + stage + ".");
  });
}

export async function updateHunt(db: Db, userId: string, huntId: string, hunt: Pick<Hunt, "title" | "criteria" | "ceiling" | "radius" | "query">, at: string): Promise<boolean> {
  const rows = await db.query(
    `UPDATE hunts SET title = $1, criteria = $2::jsonb, ceiling = $3, radius = $4, query = $5::jsonb, updated_at = $6
     WHERE id = $7 AND user_id = $8 RETURNING id`,
    [hunt.title, JSON.stringify(hunt.criteria), hunt.ceiling, hunt.radius, JSON.stringify(hunt.query ?? { keywords: "", categories: [], sources: [], active: true }), at, huntId, userId],
  );
  return rows.length > 0;
}

export async function setCeiling(db: Db, userId: string, huntId: string, ceiling: number, at: string): Promise<boolean> {
  const rows = await db.query("UPDATE hunts SET ceiling = $1, updated_at = $2 WHERE id = $3 AND user_id = $4 RETURNING id", [ceiling, at, huntId, userId]);
  return rows.length > 0;
}

export async function updateListingPrivate(db: Db, userId: string, listing: Listing, at: string): Promise<boolean> {
  const rows = await db.query(
    `UPDATE listings SET ask = $1, floor = $2, published = $3, title = $4, description = $5, condition = $6, location = $7, updated_at = $8
     WHERE id = $9 AND user_id = $10 RETURNING id`,
    [listing.ask, listing.floor, listing.published ? 1 : 0, listing.title, listing.description, listing.condition, listing.location, at, listing.id, userId],
  );
  return rows.length > 0;
}

export async function addCard(db: Db, userId: string, deal: Deal, card: FeedCard, at: string): Promise<void> {
  await db.tx(async (q) => {
    await insertCard(q, userId, deal.id, card);
    await touch(q, deal.side, userId, deal.id, at, "Added " + card.title + ".");
  });
}

export async function saveCard(db: Db, userId: string, dealId: string, card: FeedCard): Promise<boolean> {
  const rows = await db.query(
    "UPDATE cards SET payload = $1::jsonb, deleted_at = $2 WHERE id = $3 AND user_id = $4 AND deal_id = $5 RETURNING id",
    [JSON.stringify(card), card.deletedAt ?? null, card.id, userId, dealId],
  );
  return rows.length > 0;
}

export async function removeDeal(db: Db, userId: string, dealId: string): Promise<boolean> {
  return db.tx(async (q) => {
    const hunts = await q("DELETE FROM hunts WHERE id = $1 AND user_id = $2 RETURNING id", [dealId, userId]);
    const listings = hunts.length ? [] : await q("DELETE FROM listings WHERE id = $1 AND user_id = $2 RETURNING id", [dealId, userId]);
    if (!hunts.length && !listings.length) return false;
    await q("DELETE FROM cards WHERE deal_id = $1 AND user_id = $2", [dealId, userId]);
    await q("DELETE FROM approvals WHERE deal_id = $1 AND user_id = $2", [dealId, userId]);
    await q("DELETE FROM timeline WHERE deal_id = $1 AND user_id = $2", [dealId, userId]);
    await q("DELETE FROM notes WHERE deal_id = $1 AND user_id = $2", [dealId, userId]);
    return true;
  });
}

export async function insertApproval(db: Db, userId: string, deal: Deal, approval: ApprovalRequest, at: string): Promise<void> {
  await db.tx(async (q) => {
    await q(
      "INSERT INTO approvals (id, user_id, deal_id, card_id, action, amount, status, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
      [approval.id, userId, deal.id, approval.cardId ?? null, approval.action, approval.amount ?? null, approval.status, approval.createdAt],
    );
    const table = deal.side === "buy" ? "hunts" : "listings";
    if (deal.stage !== "close") {
      await q(`UPDATE ${table} SET stage = 'approval', updated_at = $1 WHERE id = $2 AND user_id = $3`, [at, deal.id, userId]);
    } else {
      await q(`UPDATE ${table} SET updated_at = $1 WHERE id = $2 AND user_id = $3`, [at, deal.id, userId]);
    }
    await addTimeline(q, userId, deal.id, at, "Approval requested: " + approval.action);
  });
}

export async function decideApproval(db: Db, userId: string, deal: Deal, approvalId: string, status: "approved" | "declined", at: string): Promise<ApprovalRequest | undefined> {
  return db.tx(async (q) => {
    const rows = await q(
      "UPDATE approvals SET status = $1, decided_at = $2 WHERE id = $3 AND user_id = $4 AND deal_id = $5 RETURNING *",
      [status, at, approvalId, userId, deal.id],
    );
    if (!rows[0]) return undefined;
    const approval = mapApproval(rows[0]);
    if (status === "approved") {
      const table = deal.side === "buy" ? "hunts" : "listings";
      await q(`UPDATE ${table} SET stage = 'close', updated_at = $1 WHERE id = $2 AND user_id = $3`, [at, deal.id, userId]);
      if (approval.cardId) {
        const cardRows = await q("SELECT payload, deleted_at FROM cards WHERE id = $1 AND user_id = $2 AND deal_id = $3", [approval.cardId, userId, deal.id]);
        if (cardRows[0]) {
          const card = mapCard(cardRows[0]);
          card.stage = "close";
          card.decision = deal.side === "buy" ? "bought" : "sold";
          await q("UPDATE cards SET payload = $1::jsonb WHERE id = $2 AND user_id = $3", [JSON.stringify(card), card.id, userId]);
        }
      }
    }
    await addTimeline(q, userId, deal.id, at, "You " + status + ": " + approval.action);
    return approval;
  });
}

export async function insertNote(db: Db, userId: string, note: Note): Promise<void> {
  await db.query(
    "INSERT INTO notes (id, user_id, deal_id, card_id, at, text, delivery) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [note.id, userId, note.dealId, note.cardId ?? null, note.at, note.text, note.delivery],
  );
}

export async function addChannel(db: Db, userId: string, listingId: string, channel: Channel, at: string): Promise<Channel[] | undefined> {
  return db.tx(async (q) => {
    const rows = await q("SELECT channels FROM listings WHERE id = $1 AND user_id = $2", [listingId, userId]);
    if (!rows[0]) return undefined;
    const channels = json<Channel[]>(rows[0].channels, []);
    if (channels.length >= 8) throw new ConflictError("Too many channels");
    channels.push(channel);
    await q("UPDATE listings SET channels = $1::jsonb, updated_at = $2 WHERE id = $3 AND user_id = $4", [JSON.stringify(channels), at, listingId, userId]);
    return channels;
  });
}

export async function findSampleHunt(db: Db, userId: string): Promise<string | undefined> {
  const rows = await db.query("SELECT id FROM hunts WHERE user_id = $1 AND label = 'sample' LIMIT 1", [userId]);
  return rows[0] ? str(rows[0], "id") : undefined;
}

export interface FeedbackRecord {
  id: string;
  kind: FeedbackKind;
  note: string;
  contact?: string;
  createdAt: string;
}

export async function insertFeedback(db: Db, row: FeedbackRecord & { userId?: string }): Promise<void> {
  await db.query(
    "INSERT INTO feedback (id, user_id, kind, note, contact, created_at) VALUES ($1,$2,$3,$4,$5,$6)",
    [row.id, row.userId ?? null, row.kind, row.note, row.contact ?? null, row.createdAt],
  );
}

export async function listFeedback(db: Db, userId: string): Promise<FeedbackRecord[]> {
  const rows = await db.query(
    "SELECT id, kind, note, contact, created_at FROM feedback WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
    [userId],
  );
  return rows.map((row) => ({
    id: str(row, "id"),
    kind: str(row, "kind") as FeedbackKind,
    note: str(row, "note"),
    contact: row.contact == null || row.contact === "" ? undefined : String(row.contact),
    createdAt: str(row, "created_at"),
  }));
}

export function accountExport(state: AppState, baseUrl: string, exportedAt: string): AccountExport {
  const doc = toAccountExport(state, baseUrl, exportedAt);
  const leaked = findPrivateKeys(doc);
  if (leaked.length) throw new Error("Refusing to export private fields: " + leaked.join(", "));
  return doc;
}
