import { createReadStream, existsSync, realpathSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, isAbsolute, join, normalize, relative, resolve } from "node:path";
import { findPrivateKeys } from "../shared/export.js";
import { EXPORT_FORMAT } from "../shared/export.js";
import { cardToOpenListing, LISTING_SCHEMA, toOpenListing } from "../shared/listingFormat.js";
import { placeholderPhoto } from "../shared/placeholder.js";
import { buildSampleHunt } from "../shared/sample.js";
import { screenMessage } from "../shared/screen.js";
import { isStageId } from "../shared/stages.js";
import { checklistFor, listStates } from "../shared/states/index.js";
import { localRedFlags, runTrustCheck, type TrustConfig } from "../shared/trust.js";
import { EBAY_SELL_URL } from "../shared/ebay.js";
import type { ApprovalRequest, Channel, Deal, FeedCard, Hunt, Listing, Note, Vehicle } from "../shared/types.js";
import { estimatePrivateParty } from "../shared/value.js";
import { InputError, parseCard, parseChannel, parseDisplayName, parseEmail, parseFeedback, parseHunt, parseListing, parseMoney, parsePassword } from "../shared/validate.js";
import { redactSecrets, type Db } from "./db.js";
import { clearSessionCookie, hashPassword, newRecoveryCode, normalizeRecoveryCode, readCookie, rid, safeEqual, SESSION_COOKIE, sha256, verifyPassword, writeSessionCookie } from "./ids.js";
import type { RenderedPage } from "./html.js";
import { renderFormat, renderMissing, renderPrivacy, renderTerms } from "./pages.js";
import { renderPublicPage } from "./publicPage.js";
import { rateLimit } from "./rate.js";
import {
  accountExport, addCard, addChannel, ConflictError, createSession, createUser, dealForUser, decideApproval,
  deleteSession, deleteUser, deleteUserSessions, findSampleHunt, findUserByEmail, insertApproval, insertHunt,
  insertFeedback, insertListing, insertNote, listFeedback, loadState, publishedListing, removeDeal, replacePassword, saveCard, setCeiling,
  setStage, updateHunt, updateListingPrivate, userForSession, type UserRecord,
} from "./store.js";

export interface AppOptions {
  db: Db;
  publicBaseUrl?: string;
  staticDir?: string;
  trust?: TrustConfig;
  now?: () => Date;
  rate?: {
    auth?: { limit: number; windowMs: number };
    write?: { limit: number; windowMs: number };
    public?: { limit: number; windowMs: number };
  };
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function sellChannels(sellOn: Array<"local" | "ebay">, at: string): Channel[] {
  return sellOn.map((item) => item === "ebay"
    ? { platform: "eBay", status: "not posted", note: "Ready for eBay. DealDesk has not posted this.", updatedAt: at }
    : { platform: "Local classifieds", status: "not posted", note: "Your own desk. DealDesk does not post this for you.", updatedAt: at });
}

function restoredCard(raw: unknown, at: string): FeedCard | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const card = raw as Record<string, unknown>;
  const title = typeof card.title === "string" && card.title.trim() ? card.title.trim().slice(0, 140) : "";
  if (!title) return undefined;
  const id = typeof card.id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(card.id) ? card.id : rid("crd");
  return {
    id, kind: "candidate", title,
    price: typeof card.price === "number" && Number.isInteger(card.price) && card.price > 0 ? card.price : undefined,
    location: typeof card.location === "string" ? card.location.slice(0, 120) : undefined,
    source: typeof card.source === "string" && card.source.trim() ? card.source.trim().slice(0, 80) : "Restored",
    sourceDetail: "Restored with your search. DealDesk did not fetch this.",
    summary: typeof card.summary === "string" && card.summary.trim() ? card.summary.trim().slice(0, 4000) : title,
    photos: [{ src: placeholderPhoto(title, 32, 1), alt: title + ", placeholder photo", placeholder: true }],
    flags: [], stage: "shortlist", decision: "new", label: "pasted", comms: [], deletedAt: null, postedAt: at,
  };
}

function restoredHunt(body: Record<string, unknown>, at: string): Hunt {
  const nested = body.query && typeof body.query === "object" ? body.query as Record<string, unknown> : {};
  const input = parseHunt({
    ...body,
    keywords: body.keywords ?? nested.keywords,
    minPrice: body.minPrice ?? nested.minPrice,
    categories: body.categories ?? nested.categories,
    sources: body.sources ?? nested.sources,
    active: body.active ?? nested.active,
  });
  const id = typeof body.id === "string" && /^hnt_[A-Za-z0-9_-]{1,64}$/.test(body.id) ? body.id : rid("hnt");
  const stage = isStageId(body.stage) ? body.stage : "brainstorm";
  const cards = Array.isArray(body.cards) ? body.cards.slice(0, 30).map((card) => restoredCard(card, at)).filter((card): card is FeedCard => !!card) : [];
  return {
    id, side: "buy", title: input.title, forWho: input.forWho, criteria: input.criteria,
    ceiling: input.ceiling, radius: input.radius, query: input.query, stage,
    createdAt: at, updatedAt: at, label: "pasted",
    labelNote: "Restored after delete.",
    cards, approvals: [], timeline: [{ at, text: "Search restored." }],
  };
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon",
  ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json",
};

const SECURITY = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "cross-origin-opener-policy": "same-origin",
  "x-dns-prefetch-control": "off",
};

const CSP_BASE = "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' https:; object-src 'none'; img-src 'self' data: https:; font-src 'self'; connect-src 'self'; worker-src 'none'";

function documentCsp(nonce?: string): string {
  if (!nonce) return CSP_BASE + "; style-src 'self'; script-src 'self'";
  return CSP_BASE + "; style-src 'nonce-" + nonce + "'; script-src 'self' 'nonce-" + nonce + "'";
}

const PUBLIC_CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept",
  "access-control-max-age": "86400",
};

export function isPrivateAddress(address: string): boolean {
  const raw = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (raw === "localhost" || raw === "::1") return true;
  const mapped = raw.startsWith("::ffff:") ? raw.slice(7) : raw;
  if (mapped.startsWith("fe80:") || mapped.startsWith("fc") || mapped.startsWith("fd")) return true;
  const parts = mapped.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) return false;
  const [a, b] = parts;
  if (a === 10 || a === 127) return true;
  if (a === 192 && b === 168) return true;
  return a === 172 && b >= 16 && b <= 31;
}

export function resolveStaticFile(rootDir: string, urlPath: string): string | null {
  let decoded: string;
  try { decoded = decodeURIComponent(urlPath); } catch { return null; }
  if (decoded.includes("\0")) return null;
  if (decoded.split("/").some((part) => part.startsWith("."))) return null;
  const root = resolve(rootDir);
  const file = normalize(join(root, decoded));
  const rel = relative(root, file);
  if (rel.startsWith("..") || isAbsolute(rel)) return null;
  if (extname(file) === ".map") return null;
  return file;
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > 200_000) throw new HttpError(413, "Body too large");
    chunks.push(buf);
  }
  if (!chunks.length) return {};
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "JSON object required");
    return value as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Invalid JSON");
  }
}

function header(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw ?? "").split(",")[0].trim();
}

export function createApp(opts: AppOptions) {
  const db = opts.db;
  const now = opts.now ?? (() => new Date());
  const iso = () => now().toISOString();
  const authRate = opts.rate?.auth ?? { limit: 10, windowMs: 15 * 60 * 1000 };
  const writeRate = opts.rate?.write ?? { limit: 120, windowMs: 60 * 1000 };
  const publicRate = opts.rate?.public ?? { limit: 60, windowMs: 60 * 1000 };
  const trustCfg: TrustConfig = { nhtsaLive: opts.trust?.nhtsaLive ?? false, fetchFn: opts.trust?.fetchFn, now };
  let dummyHash: string | undefined;

  function proxyTrusted(req: IncomingMessage): boolean {
    if (process.env.TRUST_PROXY === "1") return true;
    if (process.env.TRUST_PROXY === "0") return false;
    return isPrivateAddress(req.socket.remoteAddress ?? "");
  }

  function secure(req: IncomingMessage): boolean {
    return proxyTrusted(req) && header(req.headers["x-forwarded-proto"]) === "https";
  }

  function clientIp(req: IncomingMessage): string {
    if (proxyTrusted(req)) {
      const forwarded = header(req.headers["x-forwarded-for"]);
      if (forwarded) return forwarded.slice(0, 80);
    }
    return req.socket.remoteAddress ?? "local";
  }

  function originOf(req: IncomingMessage): string {
    if (opts.publicBaseUrl) return opts.publicBaseUrl.replace(/\/$/, "");
    const trusted = proxyTrusted(req);
    const proto = trusted ? header(req.headers["x-forwarded-proto"]) || "http" : "http";
    const host = trusted ? header(req.headers["x-forwarded-host"]) || header(req.headers.host) : header(req.headers.host);
    return proto + "://" + (host || "localhost");
  }

  function loopback(host: string): boolean {
    const name = host.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
    return name === "localhost" || name === "127.0.0.1" || name === "::1";
  }

  function assertSameOrigin(req: IncomingMessage): void {
    const origin = req.headers.origin;
    if (!origin || Array.isArray(origin)) return;
    let url: URL;
    try { url = new URL(origin); } catch { throw new HttpError(403, "Cross-site request blocked"); }
    const expected = proxyTrusted(req)
      ? header(req.headers["x-forwarded-host"]) || header(req.headers.host)
      : header(req.headers.host);
    if (url.host === expected) return;
    // The dev server proxies the browser (localhost:5173) to the API (127.0.0.1:5180). Both are this machine.
    if (loopback(url.host) && loopback(expected)) return;
    throw new HttpError(403, "Cross-site request blocked");
  }

  function transportHeaders(req: IncomingMessage): Record<string, string> {
    if (!secure(req)) return {};
    return { "strict-transport-security": "max-age=15552000; includeSubDomains" };
  }

  function send(req: IncomingMessage, res: ServerResponse, status: number, body: string, type: string, extra: Record<string, string> = {}): void {
    res.writeHead(status, { ...SECURITY, ...transportHeaders(req), "content-type": type, "cache-control": "no-store", ...extra });
    res.end(body);
  }

  function json(req: IncomingMessage, res: ServerResponse, status: number, data: unknown, extra: Record<string, string> = {}): void {
    send(req, res, status, JSON.stringify(data), "application/json; charset=utf-8", extra);
  }

  function html(req: IncomingMessage, res: ServerResponse, status: number, doc: RenderedPage): void {
    send(req, res, status, doc.html, "text/html; charset=utf-8", { "content-security-policy": documentCsp(doc.nonce) });
  }

  async function guard(req: IncomingMessage, kind: "auth" | "write" | "public"): Promise<void> {
    const rule = kind === "auth" ? authRate : kind === "write" ? writeRate : publicRate;
    const result = await rateLimit(db, kind + ":" + clientIp(req), rule.limit, rule.windowMs, now());
    if (!result.ok) throw new HttpError(429, "Too many requests. Try again in " + result.retryAfter + " seconds.");
  }

  async function actor(req: IncomingMessage): Promise<UserRecord | undefined> {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (!token) return undefined;
    return userForSession(db, sha256(token), iso());
  }

  async function requireUser(req: IncomingMessage): Promise<UserRecord> {
    const user = await actor(req);
    if (!user) throw new HttpError(401, "Sign in required");
    return user;
  }

  function publicUser(user: UserRecord) {
    return { id: user.id, email: user.email, displayName: user.displayName, createdAt: user.createdAt };
  }

  async function issueSession(user: UserRecord, req: IncomingMessage): Promise<string> {
    const token = rid("sess");
    const expires = new Date(now().getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await createSession(db, sha256(token), user.id, expires, iso());
    return writeSessionCookie(token, secure(req));
  }

  async function burnPasswordTime(password: string): Promise<false> {
    dummyHash ??= await hashPassword("not-a-hunt-user");
    await verifyPassword(password, dummyHash);
    return false;
  }

  async function flagsFor(summary: string, price: number | undefined, vehicle: Vehicle | undefined): Promise<string[]> {
    const estimate = vehicle ? estimatePrivateParty({ ...vehicle, asOfYear: now().getFullYear() }) : undefined;
    const ctx = {
      claimedYear: vehicle?.year,
      titleStatus: vehicle?.titleStatus,
      price,
      estimateMid: estimate?.supported ? estimate.mid : undefined,
      text: summary,
      vinInAd: vehicle ? Boolean(vehicle.vin) : undefined,
    };
    if (!vehicle?.vin) return localRedFlags(ctx);
    const report = await runTrustCheck(vehicle.vin, { ...ctx, vinInAd: true }, { ...trustCfg, nhtsaLive: false });
    return report.redFlags;
  }

  function serveStatic(req: IncomingMessage, res: ServerResponse, path: string, method: string): boolean {
    if (!opts.staticDir) return false;
    const root = resolve(opts.staticDir);
    let realRoot: string;
    try { realRoot = realpathSync(root); } catch { return false; }
    const requested = resolveStaticFile(root, path);
    if (!requested) return false;
    let target = requested;
    const exists = existsSync(target) && statSync(target).isFile();
    if (!exists) {
      if (extname(path)) return false;
      target = join(root, "index.html");
      if (!existsSync(target)) return false;
    }
    let realFile: string;
    try { realFile = realpathSync(target); } catch { return false; }
    const rel = relative(realRoot, realFile);
    if (rel.startsWith("..") || isAbsolute(rel)) return false;
    const hashed = realFile.includes("/assets/");
    const headers: Record<string, string | number> = {
      ...SECURITY,
      ...transportHeaders(req),
      "content-type": MIME[extname(realFile)] ?? "application/octet-stream",
      "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache",
      "content-length": statSync(realFile).size,
      ...(extname(realFile) === ".html" ? { "content-security-policy": documentCsp() } : {}),
    };
    res.writeHead(200, headers);
    if (method === "HEAD") {
      res.end();
      return true;
    }
    const stream = createReadStream(realFile);
    stream.on("error", () => {
      if (!res.headersSent) res.writeHead(404, SECURITY);
      res.end();
    });
    stream.pipe(res);
    return true;
  }

  async function mustDeal(userId: string, id: string): Promise<Deal> {
    const deal = await dealForUser(db, userId, id);
    if (!deal) throw new HttpError(404, "Not found");
    return deal;
  }

  function optionalId(value: unknown): string | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    if (typeof value !== "string" || value.length > 80) throw new HttpError(400, "id is too long");
    return value;
  }

  function publicCorsPath(path: string): boolean {
    return path === "/api/agent/inquiry" || /^\/api\/listings\/[^/]+\/listing\.json$/.test(path);
  }

  async function ready(req: IncomingMessage, res: ServerResponse, method: string): Promise<void> {
    let up = true;
    try {
      await db.query("SELECT 1");
    } catch {
      up = false;
    }
    const status = up ? 200 : 503;
    const body = up
      ? { ok: true, app: "DealDesk", version: "1.0.0", mode: { nhtsaLive: !!trustCfg.nhtsaLive, database: process.env.DATABASE_URL?.trim() ? "postgres" : "embedded" } }
      : { ok: false, app: "DealDesk" };
    if (method === "HEAD") {
      res.writeHead(status, { ...SECURITY, ...transportHeaders(req), "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "content-length": "0" });
      res.end();
      return;
    }
    return json(req, res, status, body);
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if ((req.url ?? "").length > 2048) throw new HttpError(414, "URI too long");
    const url = new URL(req.url ?? "/", "http://local");
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = (req.method ?? "GET").toUpperCase();
    let seg: string[];
    try {
      seg = path.split("/").filter(Boolean).map((part) => decodeURIComponent(part));
    } catch {
      throw new HttpError(400, "Invalid path");
    }
    for (const value of url.searchParams.values()) {
      if (value.length > 2000) throw new HttpError(400, "Query is too long");
    }
    if (method === "OPTIONS" && publicCorsPath(path)) {
      res.writeHead(204, { ...SECURITY, ...transportHeaders(req), ...PUBLIC_CORS, "content-length": "0" });
      res.end();
      return;
    }
    if (method === "POST" || method === "PATCH" || method === "DELETE") assertSameOrigin(req);
    if ((method === "POST" || method === "PATCH") && !String(req.headers["content-type"] ?? "").includes("application/json")) {
      throw new HttpError(415, "Content-Type must be application/json");
    }

    if ((path === "/api/health" || path === "/health") && (method === "GET" || method === "HEAD")) return ready(req, res, method);
    if (path === "/schema/open-listing-v1.json" && method === "GET") return json(req, res, 200, LISTING_SCHEMA, { "cache-control": "public, max-age=3600" });
    if (path === "/privacy" && method === "GET") return html(req, res, 200, renderPrivacy());
    if (path === "/terms" && method === "GET") return html(req, res, 200, renderTerms());
    if (path === "/format" && method === "GET") return html(req, res, 200, renderFormat());

    if (path === "/api/auth/signup" && method === "POST") {
      await guard(req, "auth");
      const body = await readBody(req);
      const email = parseEmail(body.email);
      const password = parsePassword(body.password);
      const displayName = parseDisplayName(body.displayName);
      const recoveryCode = newRecoveryCode();
      const user: UserRecord = {
        id: rid("usr"), email, displayName, createdAt: iso(),
        passwordHash: await hashPassword(password),
        recoveryHash: sha256(normalizeRecoveryCode(recoveryCode)),
      };
      await createUser(db, user);
      const cookie = await issueSession(user, req);
      return json(req, res, 201, { user: publicUser(user), recoveryCode }, { "set-cookie": cookie });
    }

    if (path === "/api/auth/login" && method === "POST") {
      await guard(req, "auth");
      const body = await readBody(req);
      const email = parseEmail(body.email);
      const password = typeof body.password === "string" ? body.password : "";
      const user = await findUserByEmail(db, email);
      const ok = user ? await verifyPassword(password, user.passwordHash) : await burnPasswordTime(password);
      if (!user || !ok) throw new HttpError(401, "Email or password is incorrect");
      const cookie = await issueSession(user, req);
      return json(req, res, 200, { user: publicUser(user) }, { "set-cookie": cookie });
    }

    if (path === "/api/auth/logout" && method === "POST") {
      const token = readCookie(req.headers.cookie, SESSION_COOKIE);
      if (token) await deleteSession(db, sha256(token));
      return json(req, res, 200, { ok: true }, { "set-cookie": clearSessionCookie(secure(req)) });
    }

    if (path === "/api/auth/recover" && method === "POST") {
      await guard(req, "auth");
      const body = await readBody(req);
      const email = parseEmail(body.email);
      const password = parsePassword(body.password);
      const code = typeof body.code === "string" ? body.code : "";
      const user = await findUserByEmail(db, email);
      const digest = sha256(normalizeRecoveryCode(code));
      const matches = user ? safeEqual(digest, user.recoveryHash) : safeEqual(digest, sha256("missing-user"));
      if (!user || !matches) throw new HttpError(401, "Email or recovery code is incorrect");
      await replacePassword(db, user.id, await hashPassword(password));
      await deleteUserSessions(db, user.id);
      const cookie = await issueSession(user, req);
      return json(req, res, 200, { user: publicUser(user) }, { "set-cookie": cookie });
    }

    if (path === "/api/me" && method === "GET") return json(req, res, 200, publicUser(await requireUser(req)));
    if (path === "/api/me" && method === "DELETE") {
      await guard(req, "write");
      const user = await requireUser(req);
      const body = await readBody(req);
      if (body.confirm !== "DELETE") throw new HttpError(400, "Type DELETE to confirm");
      await deleteUser(db, user.id);
      return json(req, res, 200, { ok: true }, { "set-cookie": clearSessionCookie(secure(req)) });
    }

    if (path === "/api/state" && method === "GET") return json(req, res, 200, await loadState(db, (await requireUser(req)).id));
    if (path === "/api/export" && method === "GET") {
      const user = await requireUser(req);
      const doc = accountExport(await loadState(db, user.id), originOf(req), iso());
      return json(req, res, 200, doc, { "content-disposition": "attachment; filename=\"hunt-export.json\"" });
    }

    if (path === "/api/import" && method === "POST") {
      await guard(req, "write");
      const user = await requireUser(req);
      const body = await readBody(req);
      const created = await importBundle(user.id, body);
      return json(req, res, 201, created);
    }

    if (path === "/api/hunts" && method === "POST") {
      await guard(req, "write");
      const user = await requireUser(req);
      const input = parseHunt(await readBody(req));
      const at = iso();
      const hunt: Hunt = {
        id: rid("hnt"), side: "buy", title: input.title, forWho: input.forWho, criteria: input.criteria,
        ceiling: input.ceiling, radius: input.radius, query: input.query, stage: "brainstorm", createdAt: at, updatedAt: at,
        label: "owner", cards: [], approvals: [], timeline: [{ at, text: "DealDesk opened." }],
      };
      await insertHunt(db, user.id, hunt);
      return json(req, res, 201, hunt);
    }

    if (path === "/api/listings" && method === "POST") {
      await guard(req, "write");
      const user = await requireUser(req);
      const input = parseListing(await readBody(req));
      const at = iso();
      const listing: Listing = {
        id: rid("lst"), side: "sell", ...input,
        photos: input.photos.length ? input.photos : [{ src: placeholderPhoto(input.title, 24, 1), alt: input.title + ", placeholder photo", placeholder: true }],
        channels: sellChannels(input.sellOn, at), stage: "brainstorm", createdAt: at, updatedAt: at, label: "owner",
        cards: [], approvals: [], timeline: [{ at, text: input.published ? "Listing created and published." : "Listing created. The share page is not public yet." }],
        valueSnapshots: [],
      };
      await insertListing(db, user.id, listing);
      return json(req, res, 201, listing);
    }

    if (path === "/api/hunts/restore" && method === "POST") {
      await guard(req, "write");
      const user = await requireUser(req);
      const hunt = restoredHunt(await readBody(req), iso());
      if (await dealForUser(db, user.id, hunt.id)) throw new HttpError(409, "That search is already on your desk");
      await insertHunt(db, user.id, hunt);
      return json(req, res, 201, hunt);
    }

    if (path === "/api/integrations/ebay" && method === "GET") {
      await requireUser(req);
      const clientConfigured = Boolean(process.env.EBAY_CLIENT_ID?.trim());
      return json(req, res, 200, {
        clientConfigured,
        autoPosted: false,
        publish: "manual",
        status: clientConfigured ? "Connect eBay API for 1-click auto-publish" : "Ready for eBay",
        sellUrl: EBAY_SELL_URL,
      });
    }

    if (path === "/api/feedback" && method === "POST") {
      const limited = await rateLimit(db, "feedback:" + clientIp(req), 8, 10 * 60 * 1000, now());
      if (!limited.ok) throw new HttpError(429, "Too many notes. Try again in " + limited.retryAfter + " seconds.");
      const input = parseFeedback(await readBody(req));
      const user = await actor(req);
      const id = rid("fbk");
      await insertFeedback(db, { id, userId: user?.id, kind: input.kind, note: input.note, contact: input.contact, createdAt: iso() });
      return json(req, res, 201, { id, ok: true });
    }

    if (path === "/api/feedback" && method === "GET") {
      const user = await requireUser(req);
      return json(req, res, 200, { items: await listFeedback(db, user.id) });
    }

    if (path === "/api/sample" && method === "POST") {
      await guard(req, "write");
      const user = await requireUser(req);
      const existing = await findSampleHunt(db, user.id);
      if (existing) return json(req, res, 200, await dealForUser(db, user.id, existing));
      const hunt = buildSampleHunt(rid("hnt"), iso());
      await insertHunt(db, user.id, hunt);
      return json(req, res, 201, hunt);
    }

    if (seg[0] === "api" && seg[1] === "deals" && seg[2]) {
      const user = await requireUser(req);
      const deal = await mustDeal(user.id, seg[2]);
      if (seg.length === 3 && method === "GET") return json(req, res, 200, deal);
      if (seg.length === 3 && method === "DELETE") {
        await guard(req, "write");
        await removeDeal(db, user.id, deal.id);
        return json(req, res, 200, { ok: true });
      }
      if (seg.length === 3 && method === "PATCH") {
        await guard(req, "write");
        return json(req, res, 200, await patchDeal(user.id, deal, await readBody(req)));
      }
      if (seg[3] === "listing.json" && method === "GET" && deal.side === "sell") {
        const open = toOpenListing(deal, originOf(req));
        if (findPrivateKeys(open).length) throw new HttpError(500, "Something went wrong");
        return json(req, res, 200, open);
      }
      if (seg[3] === "cards" && method === "POST" && seg.length === 4) {
        await guard(req, "write");
        const card = await pastedCard(deal, await readBody(req));
        await addCard(db, user.id, deal, card, iso());
        return json(req, res, 201, card);
      }
      if (seg[3] === "cards" && seg[4]) {
        const card = deal.cards.find((c) => c.id === seg[4]);
        if (!card) throw new HttpError(404, "Not found");
        if (seg[5] === "listing.json" && method === "GET") {
          const open = cardToOpenListing(card, originOf(req));
          if (findPrivateKeys(open).length) throw new HttpError(500, "Something went wrong");
          return json(req, res, 200, open);
        }
        if (seg[5] === "restore" && method === "POST") {
          await guard(req, "write");
          card.deletedAt = null;
          if (!await saveCard(db, user.id, deal.id, card)) throw new HttpError(404, "Not found");
          return json(req, res, 200, card);
        }
        if (seg.length === 5 && method === "DELETE") {
          await guard(req, "write");
          card.deletedAt = iso();
          if (!await saveCard(db, user.id, deal.id, card)) throw new HttpError(404, "Not found");
          return json(req, res, 200, card);
        }
        if (seg.length === 5 && method === "PATCH") {
          await guard(req, "write");
          const body = await readBody(req);
          if (body.stage !== undefined) {
            if (!isStageId(body.stage)) throw new HttpError(400, "Invalid stage");
            card.stage = body.stage;
          }
          if (body.decision !== undefined) {
            if (!["new", "chase", "pass", "bought", "sold"].includes(String(body.decision))) throw new HttpError(400, "Invalid decision");
            card.decision = body.decision as FeedCard["decision"];
          }
          if (!await saveCard(db, user.id, deal.id, card)) throw new HttpError(404, "Not found");
          return json(req, res, 200, card);
        }
      }
      if (seg[3] === "approvals" && method === "POST" && seg.length === 4) {
        await guard(req, "write");
        const body = await readBody(req);
        if (typeof body.action !== "string" || !body.action.trim() || body.action.length > 200) throw new HttpError(400, "action is required");
        const approval: ApprovalRequest = {
          id: rid("ap"), cardId: optionalId(body.cardId),
          action: body.action.trim(), amount: body.amount === undefined ? undefined : parseMoney(body.amount, "Amount"),
          createdAt: iso(), status: "pending",
        };
        await insertApproval(db, user.id, deal, approval, approval.createdAt);
        return json(req, res, 201, approval);
      }
      if (seg[3] === "approvals" && seg[4] && method === "POST") {
        await guard(req, "write");
        const body = await readBody(req);
        if (body.status !== "approved" && body.status !== "declined") throw new HttpError(400, "status must be approved or declined");
        const approval = await decideApproval(db, user.id, deal, seg[4], body.status, iso());
        if (!approval) throw new HttpError(404, "Not found");
        return json(req, res, 200, approval);
      }
      if (seg[3] === "notes" && method === "POST") {
        await guard(req, "write");
        const body = await readBody(req);
        if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 2000) throw new HttpError(400, "text is required");
        const note: Note = { id: rid("note"), at: iso(), dealId: deal.id, cardId: optionalId(body.cardId), text: body.text.trim(), delivery: "queued-local" };
        await insertNote(db, user.id, note);
        return json(req, res, 201, note);
      }
      if (seg[3] === "channels" && method === "POST" && deal.side === "sell") {
        await guard(req, "write");
        const at = iso();
        const channel = parseChannel(await readBody(req), at);
        try {
          const channels = await addChannel(db, user.id, deal.id, channel, at);
          if (!channels) throw new HttpError(404, "Not found");
          return json(req, res, 201, channels);
        } catch (error) {
          if (error instanceof ConflictError) throw new HttpError(400, error.message);
          throw error;
        }
      }
    }

    if (seg[0] === "api" && seg[1] === "listings" && seg[2] && seg[3] === "listing.json" && method === "GET") {
      const open = await publishedListing(db, seg[2], originOf(req));
      if (!open) throw new HttpError(404, "Not found");
      return json(req, res, 200, open, PUBLIC_CORS);
    }

    if (path === "/api/agent/inquiry" && method === "POST") {
      await guard(req, "public");
      const body = await readBody(req);
      if (typeof body.listingId !== "string" || body.listingId.length > 80 || typeof body.text !== "string" || !body.text.trim()) throw new HttpError(400, "listingId and text are required");
      const rows = await db.query("SELECT id, user_id, ask, floor FROM listings WHERE id = $1 AND published = 1", [body.listingId]);
      if (!rows[0]) throw new HttpError(404, "Not found");
      const ownerId = String(rows[0].user_id);
      const ask = Number(rows[0].ask);
      const floor = Number(rows[0].floor);
      const text = body.text.trim().slice(0, 2000);
      const from = typeof body.from === "string" && body.from.trim() ? body.from.trim().slice(0, 60) : "Inquiry";
      const screen = screenMessage(text, ask, floor);
      const at = iso();
      const deal = await dealForUser(db, ownerId, String(rows[0].id));
      if (!deal || deal.side !== "sell") throw new HttpError(404, "Not found");
      const card: FeedCard = {
        id: rid("crd"), kind: "lead", title: from + " via inquiry", source: "Inquiry",
        sourceDetail: "Received on your published listing. DealDesk did not contact this person.",
        summary: text, photos: [], location: undefined,
        flags: screen.screen === "scam" ? ["Scam pattern"] : screen.screen === "lowball" ? ["Below your private minimum"] : [],
        stage: "screened", decision: screen.screen === "scam" ? "pass" : "new", label: "inquiry",
        postedAt: at, deletedAt: null,
        comms: [{ id: rid("msg"), from, channel: "Inquiry", at, text, screen: screen.screen, reason: screen.reason, label: "inquiry" }],
      };
      await addCard(db, ownerId, deal, card, at);
      return json(req, res, 201, { received: true, screen: screen.screen, policy: "The owner approves any price or meetup. This endpoint does not share contact details." }, PUBLIC_CORS);
    }

    if (seg[0] === "api" && seg[1] === "trust" && seg[2] && method === "GET") {
      await guard(req, "public");
      const q = url.searchParams;
      const title = q.get("titleStatus");
      const report = await runTrustCheck(seg[2], {
        claimedYear: q.get("year") ? Number(q.get("year")) : undefined,
        titleStatus: title === "clean" || title === "rebuilt" || title === "salvage" || title === "unknown" || title === "none" ? title : undefined,
        price: q.get("price") ? Number(q.get("price")) : undefined,
        estimateMid: q.get("estimateMid") ? Number(q.get("estimateMid")) : undefined,
        vinInAd: q.get("vinInAd") === "false" ? false : undefined,
        text: q.get("text") ?? undefined,
      }, trustCfg);
      return json(req, res, 200, report);
    }

    if (path === "/api/value" && method === "GET") {
      await guard(req, "public");
      const q = url.searchParams;
      const year = Number(q.get("year"));
      const make = q.get("make") ?? "";
      const model = q.get("model") ?? "";
      if (!year || !make || !model) throw new HttpError(400, "year, make, and model are required");
      const title = q.get("titleStatus");
      const titleStatus = title === "clean" || title === "rebuilt" || title === "salvage" || title === "unknown" || title === "none" ? title : "clean";
      return json(req, res, 200, estimatePrivateParty({
        year, make, model, miles: q.get("miles") ? Number(q.get("miles")) : undefined,
        titleStatus, asOfYear: now().getFullYear(),
      }));
    }

    if (path === "/api/checklist" && method === "GET") {
      const q = url.searchParams;
      const code = (q.get("state") ?? "UT").toUpperCase();
      const side = q.get("side") === "sell" ? "sell" : "buy";
      let vehicle: Vehicle | undefined;
      if (q.get("year") && q.get("make") && q.get("model")) {
        const title = q.get("titleStatus");
        vehicle = {
          year: Number(q.get("year")), make: q.get("make") ?? "", model: q.get("model") ?? "",
          titleStatus: title === "clean" || title === "rebuilt" || title === "salvage" || title === "unknown" || title === "none" ? title : "unknown",
          ohv: q.get("ohv") === "1",
          vin: q.get("vin") ?? undefined,
          miles: q.get("miles") ? Number(q.get("miles")) : undefined,
        };
      }
      const list = checklistFor(code, side, vehicle, now().getFullYear());
      if (!list) return json(req, res, 404, { error: "No close checklist for that state yet", states: listStates() });
      return json(req, res, 200, { state: code, sections: list, states: listStates() });
    }

    if (seg[0] === "l" && seg[1] && method === "GET") {
      const open = await publishedListing(db, seg[1], originOf(req));
      if (!open) return html(req, res, 404, renderMissing());
      const base = originOf(req);
      return html(req, res, 200, renderPublicPage(open, base + "/l/" + open.id, base + "/api/listings/" + open.id + "/listing.json"));
    }

    if (seg[0] === "api") throw new HttpError(404, "Not found");
    if ((method === "GET" || method === "HEAD") && serveStatic(req, res, path === "/" ? "/index.html" : path, method)) return;
    throw new HttpError(404, "Not found");
  }

  async function pastedCard(deal: Deal, body: Record<string, unknown>): Promise<FeedCard> {
    const input = parseCard(body);
    const at = iso();
    const flags = await flagsFor(input.summary, input.price, input.vehicle);
    const card: FeedCard = {
      id: rid("crd"),
      kind: deal.side === "buy" ? "candidate" : "lead",
      title: input.title,
      price: input.price,
      location: input.location,
      source: input.source,
      sourceUrl: input.sourceUrl,
      sourceDetail: "You pasted this into DealDesk. DealDesk did not fetch the page.",
      summary: input.summary,
      photos: input.photos.length ? input.photos : [{ src: placeholderPhoto(input.title, 28, 1), alt: input.title + ", placeholder photo", placeholder: true }],
      vehicle: input.vehicle,
      flags,
      stage: deal.side === "sell" ? "screened" : "shortlist",
      decision: "new",
      label: "pasted",
      labelNote: "Pasted by you.",
      comms: [],
      deletedAt: null,
      postedAt: at,
    };
    if (deal.side === "sell") {
      const screen = screenMessage(input.summary, deal.ask, deal.floor);
      card.comms = [{ id: rid("msg"), from: input.source, channel: "Pasted", at, text: input.summary.slice(0, 1000), screen: screen.screen, reason: screen.reason, label: "pasted" }];
      if (screen.screen === "scam") {
        card.decision = "pass";
        card.flags = [...new Set([...card.flags, "Scam pattern"])];
      } else if (screen.screen === "lowball") card.flags = [...new Set([...card.flags, "Below your private minimum"])];
    }
    return card;
  }

  async function patchDeal(userId: string, deal: Deal, body: Record<string, unknown>): Promise<Deal> {
    const at = iso();
    if (deal.side === "buy" && body.floor !== undefined) throw new HttpError(400, "A hunt has a ceiling, not a floor");
    if (deal.side === "sell" && body.ceiling !== undefined) throw new HttpError(400, "A listing has a floor, not a ceiling");
    if (body.stage !== undefined) {
      if (!isStageId(body.stage)) throw new HttpError(400, "Invalid stage");
      await setStage(db, userId, deal, body.stage, at);
    }
    const searchEdit = deal.side === "buy" && ["title", "criteria", "radius", "keywords", "minPrice", "categories", "sources", "active"].some((key) => key in body);
    if (searchEdit) {
      const input = parseHunt({ ...body, forWho: deal.forWho, ceiling: body.ceiling ?? deal.ceiling, title: body.title ?? deal.title, criteria: body.criteria ?? deal.criteria, radius: body.radius ?? deal.radius });
      if (!await updateHunt(db, userId, deal.id, input, at)) throw new HttpError(404, "Not found");
    } else if (deal.side === "buy" && body.ceiling !== undefined) {
      const ceiling = parseMoney(body.ceiling, "Private ceiling");
      if (!await setCeiling(db, userId, deal.id, ceiling, at)) throw new HttpError(404, "Not found");
    }
    if (deal.side === "sell" && ["floor", "ask", "published", "title", "description", "condition", "location"].some((k) => k in body)) {
      const next: Listing = { ...deal };
      if (body.floor !== undefined) next.floor = parseMoney(body.floor, "Private floor");
      if (body.ask !== undefined) next.ask = parseMoney(body.ask, "Asking price");
      if (next.floor > next.ask) throw new HttpError(400, "Private floor cannot be above the asking price");
      if (body.published !== undefined) next.published = body.published === true;
      if (typeof body.title === "string") next.title = body.title.trim().slice(0, 140);
      if (typeof body.description === "string") next.description = body.description.trim().slice(0, 4000);
      if (typeof body.condition === "string") next.condition = body.condition.trim().slice(0, 160);
      if (typeof body.location === "string") next.location = body.location.trim().slice(0, 120);
      if (!next.title || !next.description || !next.location) throw new HttpError(400, "Title, description, and location are required");
      if (!await updateListingPrivate(db, userId, next, at)) throw new HttpError(404, "Not found");
    }
    const updated = await dealForUser(db, userId, deal.id);
    if (!updated) throw new HttpError(404, "Not found");
    return updated;
  }

  async function importBundle(userId: string, body: Record<string, unknown>): Promise<{ hunts: number; listings: number }> {
    if (body.format !== EXPORT_FORMAT) throw new HttpError(400, "format must be hunt-account-export/v1");
    const hunts = Array.isArray(body.hunts) ? body.hunts : null;
    const listings = Array.isArray(body.listings) ? body.listings : null;
    if (!hunts || !listings) throw new HttpError(400, "hunts and listings must be arrays");
    if (hunts.length + listings.length > 40) throw new HttpError(400, "Import at most 40 records at a time");
    let huntCount = 0;
    let listingCount = 0;
    for (const raw of hunts) {
      if (!raw || typeof raw !== "object") throw new HttpError(400, "Invalid hunt");
      const hunt = raw as Record<string, unknown>;
      const cards = Array.isArray(hunt.cards) ? hunt.cards.slice(0, 30) : [];
      const at = iso();
      const prices = cards.map((c) => (c && typeof c === "object" && typeof (c as { price?: unknown }).price === "number" ? (c as { price: number }).price : 0)).filter((n) => n > 0);
      const built = buildImportedHunt(hunt, cards, prices.length ? Math.max(...prices) : 1, at);
      await insertHunt(db, userId, built);
      huntCount += 1;
    }
    for (const raw of listings) {
      if (!raw || typeof raw !== "object") throw new HttpError(400, "Invalid listing");
      const built = buildImportedListing(raw as Record<string, unknown>, iso());
      await insertListing(db, userId, built);
      listingCount += 1;
    }
    return { hunts: huntCount, listings: listingCount };
  }

  function buildImportedHunt(raw: Record<string, unknown>, cards: unknown[], ceiling: number, at: string): Hunt {
    const title = typeof raw.title === "string" && raw.title.trim() ? raw.title.trim().slice(0, 140) : "";
    if (!title) throw new HttpError(400, "Imported hunt needs a title");
    const criteria = Array.isArray(raw.criteria) ? raw.criteria.filter((c): c is string => typeof c === "string" && !!c.trim()).slice(0, 12).map((c) => c.trim().slice(0, 120)) : [];
    return {
      id: rid("hnt"), side: "buy", title, forWho: "", criteria: criteria.length ? criteria : ["Imported hunt"],
      ceiling, radius: typeof raw.radius === "string" && raw.radius.trim() ? raw.radius.trim().slice(0, 120) : "Not set",
      query: { keywords: "", categories: [], sources: [], active: true },
      stage: "brainstorm", createdAt: at, updatedAt: at, label: "pasted",
      labelNote: "Imported. The private ceiling was not in the file, so it was set from the highest pasted price, or to $1. Change it.",
      approvals: [], timeline: [{ at, text: "Imported. Set the private ceiling." }],
      cards: cards.map((rawCard) => importedCard(rawCard, at)),
    };
  }

  function importedCard(raw: unknown, at: string): FeedCard {
    const card = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const title = typeof card.title === "string" && card.title.trim() ? card.title.trim().slice(0, 140) : "Imported candidate";
    const price = typeof card.price === "number" && Number.isInteger(card.price) && card.price > 0 ? card.price : undefined;
    return {
      id: rid("crd"), kind: "candidate", title, price,
      location: typeof card.location === "string" ? card.location.slice(0, 120) : undefined,
      source: typeof card.source === "string" && card.source.trim() ? card.source.trim().slice(0, 80) : "Imported",
      sourceDetail: "Imported from your export. DealDesk did not fetch this.",
      summary: typeof card.summary === "string" && card.summary.trim() ? card.summary.trim().slice(0, 4000) : title,
      photos: [{ src: placeholderPhoto(title, 40, 1), alt: title + ", placeholder photo", placeholder: true }],
      flags: [], stage: "shortlist", decision: "new", label: "pasted", comms: [], deletedAt: null, postedAt: at,
    };
  }

  function buildImportedListing(raw: Record<string, unknown>, at: string): Listing {
    const title = typeof raw.title === "string" && raw.title.trim() ? raw.title.trim().slice(0, 140) : "";
    const description = typeof raw.description === "string" ? raw.description.trim().slice(0, 4000) : "";
    const price = raw.price && typeof raw.price === "object" ? (raw.price as { amount?: unknown }).amount : undefined;
    if (!title || !description || typeof price !== "number" || !Number.isInteger(price) || price < 1) throw new HttpError(400, "Imported listing needs a title, description, and whole-dollar price");
    return {
      id: rid("lst"), side: "sell", title, ask: price, floor: price,
      condition: typeof raw.condition === "string" ? raw.condition.slice(0, 160) : "Not set",
      description,
      highlights: Array.isArray(raw.highlights) ? raw.highlights.filter((h): h is string => typeof h === "string").slice(0, 12) : [],
      includes: Array.isArray(raw.includes) ? raw.includes.filter((h): h is string => typeof h === "string").slice(0, 12) : [],
      location: typeof raw.location === "string" && raw.location.trim() ? raw.location.trim().slice(0, 120) : "Not set",
      photos: [{ src: placeholderPhoto(title, 16, 1), alt: title + ", placeholder photo", placeholder: true }],
      channels: [], stage: "brainstorm", createdAt: at, updatedAt: at, label: "pasted", published: false,
      labelNote: "Imported. The private floor was not in the file, so it was set equal to the asking price. The share page is unpublished.",
      cards: [], approvals: [], timeline: [{ at, text: "Imported. Set the private floor before you publish." }], valueSnapshots: [],
    };
  }

  async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      await route(req, res);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : error instanceof InputError ? 400 : error instanceof ConflictError ? 409 : 500;
      const message = status === 500 ? "Something went wrong" : error instanceof Error ? error.message : "Something went wrong";
      if (status === 500) console.error(redactSecrets(error instanceof Error ? error.stack ?? error.message : String(error)));
      if (!res.headersSent) json(req, res, status, { error: message }, status === 429 ? { "retry-after": "30" } : {});
      else res.end();
    }
  }

  return { handler, db };
}
