import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, startApp, type Running } from "./http.js";

let app: Running;

beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.close(); });

async function signup(email: string): Promise<string> {
  const reply = await call(app.base, "/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email, password: "hunt-desk-1", displayName: "Note Taker" }),
  });
  expect(reply.status).toBe(201);
  return reply.cookie;
}

describe("feedback", () => {
  it("stores a note for the signed-in person and hides it from everyone else", async () => {
    const ada = await signup("feedback-one@example.com");
    const bea = await signup("feedback-two@example.com");
    const sent = await call(app.base, "/api/feedback", {
      method: "POST",
      cookie: ada,
      body: JSON.stringify({ kind: "feature", note: "Dark mode for late hunts", contact: "ada@example.com" }),
    });
    expect(sent.status).toBe(201);
    expect(typeof sent.json?.id).toBe("string");

    const own = await call(app.base, "/api/feedback", { cookie: ada });
    expect(own.status).toBe(200);
    expect(own.text).toContain("Dark mode for late hunts");
    expect(own.text).toContain("feature");

    const other = await call(app.base, "/api/feedback", { cookie: bea });
    expect(other.status).toBe(200);
    expect(other.text).not.toContain("Dark mode for late hunts");

    const stranger = await call(app.base, "/api/feedback");
    expect(stranger.status).toBe(401);

    const guest = await call(app.base, "/api/feedback", {
      method: "POST",
      body: JSON.stringify({ kind: "general", note: "Signed out and still saved" }),
    });
    expect(guest.status).toBe(201);
    const still = await call(app.base, "/api/feedback", { cookie: ada });
    expect(still.text).not.toContain("Signed out and still saved");
  });

  it("rejects a bad note and rate limits a burst", async () => {
    const bad = await call(app.base, "/api/feedback", {
      method: "POST",
      body: JSON.stringify({ kind: "essay", note: "no" }),
    });
    expect(bad.status).toBe(400);

    let limited = 0;
    for (let i = 0; i < 9; i++) {
      const reply = await call(app.base, "/api/feedback", {
        method: "POST",
        body: JSON.stringify({ kind: "bug", note: "Burst " + i }),
      });
      if (reply.status === 429) limited = reply.status;
    }
    expect(limited).toBe(429);
  });
});
