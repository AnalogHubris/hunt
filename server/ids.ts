import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function scryptAsync(password: string, salt: string, keylen: number, N: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, { N, r: 8, p: 1 }, (err, derived) => err ? reject(err) : resolve(derived));
  });
}
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function rid(prefix: string): string {
  return prefix + "_" + randomBytes(16).toString("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function newRecoveryCode(): string {
  const bytes = randomBytes(16);
  let raw = "";
  for (let i = 0; i < 16; i++) raw += ALPHABET[bytes[i] % ALPHABET.length];
  return raw.slice(0, 4) + "-" + raw.slice(4, 8) + "-" + raw.slice(8, 12) + "-" + raw.slice(12, 16);
}

export function normalizeRecoveryCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export async function hashPassword(password: string): Promise<string> {
  const N = Number(process.env.HUNT_SCRYPT_N ?? 16384);
  const salt = randomBytes(16).toString("base64url");
  const hash = await scryptAsync(password, salt, 32, N);
  return `scrypt$${N}$${salt}$${hash.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, nRaw, salt, encoded] = stored.split("$");
  if (algo !== "scrypt" || !nRaw || !salt || !encoded) return false;
  const N = Number(nRaw);
  const expected = Buffer.from(encoded, "base64url");
  if (!N || expected.length === 0) return false;
  const hash = await scryptAsync(password, salt, expected.length, N);
  if (hash.length !== expected.length) return false;
  return timingSafeEqual(hash, expected);
}

export const SESSION_COOKIE = "hunt_session";

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export function writeSessionCookie(token: string, secure: boolean, maxAge = 60 * 60 * 24 * 30): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

export function clearSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}
