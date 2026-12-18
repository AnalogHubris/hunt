import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findPrivateKeys } from "../shared/export.js";
import { call, startApp, type Running } from "./http.js";

let app: Running;

beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.close(); });

async function signup(email: string): Promise<string> {
  const reply = await call(app.base, "/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email, password: "hunt-desk-1", displayName: "Searcher" }),
  });
  expect(reply.status).toBe(201);
  return reply.cookie;
}

describe("saved searches", () => {
  it("updates a hunt, hides the private minimum from export, and restores a delete", async () => {
    const cookie = await signup("search-one@example.com");
    const created = await call(app.base, "/api/hunts", {
      method: "POST",
      cookie,
      body: JSON.stringify({
        title: "Bicycle hunt", criteria: "One bicycle", ceiling: 800, radius: "20 miles",
        keywords: "steel", minPrice: 100, categories: "Bikes", sources: "A friend", active: true,
      }),
    });
    expect(created.status).toBe(201);
    const id = String(created.json?.id);

    const patched = await call(app.base, "/api/deals/" + id, {
      method: "PATCH",
      cookie,
      body: JSON.stringify({
        title: "City bicycle hunt", keywords: "steel frame", minPrice: 424242, ceiling: 500000,
        categories: ["Bikes"], sources: ["Craigslist"], active: false, criteria: "Steel frame", radius: "10 miles",
      }),
    });
    expect(patched.status).toBe(200);
    expect(patched.json?.title).toBe("City bicycle hunt");
    expect(patched.json?.query).toMatchObject({ keywords: "steel frame", minPrice: 424242, active: false, categories: ["Bikes"], sources: ["Craigslist"] });

    const own = await call(app.base, "/api/state", { cookie });
    expect(own.text).toContain("424242");
    const exported = await call(app.base, "/api/export", { cookie });
    expect(exported.status).toBe(200);
    expect(findPrivateKeys(exported.json)).toEqual([]);
    expect(exported.text).not.toContain("424242");
    expect(exported.text).not.toContain("minPrice");

    const removed = await call(app.base, "/api/deals/" + id, { method: "DELETE", cookie });
    expect(removed.status).toBe(200);
    const gone = await call(app.base, "/api/state", { cookie });
    expect(gone.text).not.toContain("City bicycle hunt");

    const restored = await call(app.base, "/api/hunts/restore", {
      method: "POST",
      cookie,
      body: JSON.stringify(patched.json),
    });
    expect(restored.status).toBe(201);
    expect(restored.json?.id).toBe(id);
    const back = await call(app.base, "/api/state", { cookie });
    expect(back.text).toContain("City bicycle hunt");
    expect(back.text).toContain("steel frame");
  });

  it("drafts eBay as a manual step and never auto-posts", async () => {
    const previous = process.env.EBAY_CLIENT_ID;
    process.env.EBAY_CLIENT_ID = "test-client";
    try {
      const cookie = await signup("search-two@example.com");
      const status = await call(app.base, "/api/integrations/ebay", { cookie });
      expect(status.status).toBe(200);
      expect(status.json).toMatchObject({
        clientConfigured: true,
        autoPosted: false,
        publish: "manual",
        sellUrl: "https://www.ebay.com/sl/sell",
        status: "Connect eBay API for 1-click auto-publish",
      });
      expect(status.text).not.toContain("test-client");

      const listing = await call(app.base, "/api/listings", {
        method: "POST",
        cookie,
        body: JSON.stringify({
          title: "City bicycle", ask: 400, floor: 200, condition: "Used",
          description: "Fictional bicycle.", location: "Sample City", sellOn: ["ebay", "local"],
        }),
      });
      expect(listing.status).toBe(201);
      const channels = listing.json?.channels as { platform: string; status: string }[];
      expect(channels.map((item) => item.platform).sort()).toEqual(["Local classifieds", "eBay"]);
      expect(channels.every((item) => item.status === "not posted")).toBe(true);
    } finally {
      if (previous === undefined) delete process.env.EBAY_CLIENT_ID;
      else process.env.EBAY_CLIENT_ID = previous;
    }
  });

  it("says the manual draft is ready when no eBay client id is configured", async () => {
    const previous = process.env.EBAY_CLIENT_ID;
    delete process.env.EBAY_CLIENT_ID;
    try {
      const cookie = await signup("search-ebay-off@example.com");
      const status = await call(app.base, "/api/integrations/ebay", { cookie });
      expect(status.json).toMatchObject({
        clientConfigured: false,
        autoPosted: false,
        publish: "manual",
        status: "Ready for eBay",
      });
    } finally {
      if (previous === undefined) delete process.env.EBAY_CLIENT_ID;
      else process.env.EBAY_CLIENT_ID = previous;
    }
  });
});
