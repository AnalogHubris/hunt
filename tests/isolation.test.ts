import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findPrivateKeys } from "../shared/export.js";
import { call, startApp, type Running } from "./http.js";

let app: Running;
const FLOOR = 424242;
const CEILING = 868686;
const NOTE = "SECRETNOTE";

beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.close(); });

async function signup(email: string, name: string) {
  const reply = await call(app.base, "/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email, password: "hunt-desk-1", displayName: name }),
  });
  expect(reply.status).toBe(201);
  expect(reply.cookie).toMatch(/^hunt_session=/);
  expect(typeof (reply.json?.recoveryCode)).toBe("string");
  return reply.cookie;
}

describe("accounts stay separate", () => {
  it("hides one person's hunts, listings, floor, and ceiling from everyone else", async () => {
    const ada = await signup("buyer-one@example.com", "Buyer One");
    const bea = await signup("seller-two@example.com", "Seller Two");

    const hunt = await call(app.base, "/api/hunts", {
      method: "POST", cookie: ada,
      body: JSON.stringify({ title: "Quiet test hunt", criteria: "One bicycle", ceiling: CEILING, radius: "10 miles", forWho: NOTE }),
    });
    expect(hunt.status).toBe(201);
    const huntId = String(hunt.json?.id);

    const listing = await call(app.base, "/api/listings", {
      method: "POST", cookie: ada,
      body: JSON.stringify({
        title: "City bicycle", ask: 500000, floor: FLOOR, condition: "Used, rides well",
        description: "A fictional bicycle used to prove the private floor stays private.",
        location: "Sample City", highlights: "Steel frame", published: false,
      }),
    });
    expect(listing.status).toBe(201);
    const listingId = String(listing.json?.id);

    const own = await call(app.base, "/api/state", { cookie: ada });
    expect(own.status).toBe(200);
    expect(own.text).toContain(String(FLOOR));
    expect(own.text).toContain(String(CEILING));
    expect(own.text).toContain(NOTE);

    const other = await call(app.base, "/api/state", { cookie: bea });
    expect(other.status).toBe(200);
    expect(other.text).not.toContain("City bicycle");
    expect(other.text).not.toContain(String(FLOOR));
    expect(other.text).not.toContain(NOTE);

    for (const path of ["/api/deals/" + listingId, "/api/deals/" + huntId, "/api/deals/" + listingId + "/listing.json"]) {
      const peek = await call(app.base, path, { cookie: bea });
      expect(peek.status).toBe(404);
      expect(peek.text).not.toContain(String(FLOOR));
    }
    const stranger = await call(app.base, "/api/state");
    expect(stranger.status).toBe(401);

    const hidden = await call(app.base, "/l/" + listingId);
    expect(hidden.status).toBe(404);
    expect(hidden.text).not.toContain(String(FLOOR));
    const hiddenJson = await call(app.base, "/api/listings/" + listingId + "/listing.json");
    expect(hiddenJson.status).toBe(404);

    const published = await call(app.base, "/api/deals/" + listingId, {
      method: "PATCH", cookie: ada, body: JSON.stringify({ published: true }),
    });
    expect(published.status).toBe(200);

    const page = await call(app.base, "/l/" + listingId);
    expect(page.status).toBe(200);
    expect(page.text).toContain("City bicycle");
    expect(page.text).toContain("og:title");
    expect(page.text).not.toContain(String(FLOOR));
    expect(page.text).not.toContain(String(CEILING));
    expect(page.text).not.toContain(NOTE);

    const open = await call(app.base, "/api/listings/" + listingId + "/listing.json");
    expect(open.status).toBe(200);
    expect(open.json?.format).toBe("open-listing/v1");
    expect(findPrivateKeys(open.json)).toEqual([]);
    expect(open.text).not.toContain(String(FLOOR));
    expect(open.text).not.toMatch(/"floor"\s*:/);

    const ownerFile = await call(app.base, "/api/deals/" + listingId + "/listing.json", { cookie: ada });
    expect(ownerFile.text).not.toContain(String(FLOOR));
    expect(findPrivateKeys(ownerFile.json)).toEqual([]);

    const exported = await call(app.base, "/api/export", { cookie: ada });
    expect(exported.status).toBe(200);
    expect(exported.json?.format).toBe("hunt-account-export/v1");
    expect(findPrivateKeys(exported.json)).toEqual([]);
    expect(exported.text).not.toContain(String(FLOOR));
    expect(exported.text).not.toContain(String(CEILING));
    expect(exported.text).not.toContain(NOTE);

    const inquiry = await call(app.base, "/api/agent/inquiry", {
      method: "POST",
      body: JSON.stringify({ listingId, text: "I can pay 1000 cash today", from: "Passerby" }),
    });
    expect(inquiry.status).toBe(201);
    expect(inquiry.json?.screen).toBe("lowball");
    expect(inquiry.text).not.toContain(String(FLOOR));
    expect(inquiry.json?.reason).toBeUndefined();

    const sample = await call(app.base, "/api/sample", { method: "POST", cookie: bea, body: "{}" });
    expect(sample.status).toBe(201);
    expect(sample.text).toMatch(/Sample/);
    expect(sample.text).toMatch(/did not fetch/i);
    const again = await call(app.base, "/api/sample", { method: "POST", cookie: bea, body: "{}" });
    expect(again.json?.id).toBe(sample.json?.id);
  });

  it("rejects a cross-site write and a duplicate email", async () => {
    const cross = await call(app.base, "/api/auth/login", {
      method: "POST",
      headers: { origin: "https://evil.example" },
      body: JSON.stringify({ email: "buyer-one@example.com", password: "hunt-desk-1" }),
    });
    expect(cross.status).toBe(403);
    const loopback = await call(app.base, "/api/auth/login", {
      method: "POST",
      headers: { origin: "http://localhost:5173" },
      body: JSON.stringify({ email: "buyer-one@example.com", password: "not-the-password" }),
    });
    expect(loopback.status).toBe(401);
    const bare = await call(app.base, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ email: "buyer-one@example.com", password: "hunt-desk-1" }),
    });
    expect(bare.status).toBe(415);
    const dup = await call(app.base, "/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email: "buyer-one@example.com", password: "hunt-desk-1", displayName: "Buyer One" }),
    });
    expect(dup.status).toBe(409);
    const wrong = await call(app.base, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "buyer-one@example.com", password: "not-the-password" }),
    });
    expect(wrong.status).toBe(401);
    expect(wrong.json?.error).toBe("Email or password is incorrect");
  });
});

describe("auth rate limit", () => {
  it("returns 429 after the configured number of signups", async () => {
    const limited = await startApp({ auth: { limit: 3, windowMs: 60_000 } });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 4; i++) {
        const reply = await call(limited.base, "/api/auth/signup", {
          method: "POST",
          body: JSON.stringify({ email: "rate-" + i + "@example.com", password: "hunt-desk-1", displayName: "Rate" }),
        });
        statuses.push(reply.status);
      }
      expect(statuses.slice(0, 3)).toEqual([201, 201, 201]);
      expect(statuses[3]).toBe(429);
    } finally {
      await limited.close();
    }
  });
});
