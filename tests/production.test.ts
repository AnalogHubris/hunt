import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { safeAppHref } from "../shared/safeUrl.js";
import { isPrivateAddress, resolveStaticFile, createApp } from "../server/app.js";
import { createMemoryDb, databaseMode, migrate, postgresSsl, redactSecrets } from "../server/db.js";
import { listenConfig, listenTarget } from "../server/listen.js";
import { call } from "./http.js";

describe("production bind and database selection", () => {
  it("defaults to port 5180 on every interface", () => {
    expect(listenConfig({})).toEqual({ port: 5180, host: "0.0.0.0" });
    expect(listenConfig({ PORT: "8080", HOST: "127.0.0.1" })).toEqual({ port: 8080, host: "127.0.0.1" });
    expect(listenTarget({ port: 5180, host: "0.0.0.0" })).toEqual({ port: 5180 });
    expect(listenTarget({ port: 8080, host: "127.0.0.1" })).toEqual({ port: 8080, host: "127.0.0.1" });
    expect(() => listenConfig({ PORT: "nope" })).toThrow(/PORT/);
    expect(() => listenConfig({ HOST: "http://evil" })).toThrow(/HOST/);
  });

  it("uses Postgres only when DATABASE_URL is set", () => {
    expect(databaseMode({})).toBe("embedded");
    expect(databaseMode({ DATABASE_URL: "  " })).toBe("embedded");
    expect(databaseMode({ DATABASE_URL: "postgres://hunt@db/hunt" })).toBe("postgres");
  });

  it("chooses TLS from the URL and keeps private hosts unencrypted unless asked", () => {
    expect(postgresSsl("postgres://hunt:secret@127.0.0.1:5432/hunt", {})).toBeUndefined();
    expect(postgresSsl("postgres://hunt:secret@10.1.2.3:5432/hunt", {})).toBeUndefined();
    expect(postgresSsl("postgres://hunt:secret@db.example:5432/hunt", {})).toEqual({ rejectUnauthorized: true });
    expect(postgresSsl("postgres://hunt:secret@db.example:5432/hunt?sslmode=disable", {})).toBeUndefined();
    expect(postgresSsl("postgres://hunt:secret@127.0.0.1:5432/hunt?sslmode=require", {})).toEqual({ rejectUnauthorized: true });
    expect(postgresSsl("postgres://hunt:secret@db.example:5432/hunt", { DATABASE_SSL: "disable" })).toBeUndefined();
    expect(redactSecrets("connect failed postgres://hunt:secret@db/hunt")).toBe("connect failed postgres://[redacted]");
  });
});

describe("static files stay inside the build", () => {
  it("rejects traversal, dotfiles, and source maps", async () => {
    const root = await mkdtemp(join(tmpdir(), "hunt-static-"));
    await writeFile(join(root, "index.html"), "home");
    const outside = join(tmpdir(), "hunt-secret-" + Date.now() + ".txt");
    await writeFile(outside, "SECRETFILE");
    expect(resolveStaticFile(root, "/index.html")).toBe(join(root, "index.html"));
    expect(resolveStaticFile(root, "/%2e%2e/" + outside.split("/").pop())).toBeNull();
    expect(resolveStaticFile(root, "/../" + outside)).toBeNull();
    expect(resolveStaticFile(root, "/.env")).toBeNull();
    expect(resolveStaticFile(root, "/assets/app.js.map")).toBeNull();
    expect(resolveStaticFile(root, "/%00/index.html")).toBeNull();
  });
});

describe("hosted request hardening", () => {
  const servers: Array<() => Promise<void>> = [];
  afterAll(async () => {
    for (const close of servers) await close();
  });

  async function boot(staticDir?: string) {
    const db = await createMemoryDb();
    await migrate(db);
    const { handler } = createApp({ db, publicBaseUrl: "http://hunt.test", staticDir, trust: { nhtsaLive: false } });
    const server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = address && typeof address === "object" ? address.port : 0;
    const base = "http://127.0.0.1:" + port;
    servers.push(() => new Promise<void>((resolve, reject) => {
      server.close((err) => err ? reject(err) : resolve());
    }).then(() => db.close()));
    return base;
  }

  it("returns 503 when the database cannot answer", async () => {
    const db = {
      query: async () => { throw new Error("connection refused"); },
      tx: async () => { throw new Error("connection refused"); },
      close: async () => {},
    };
    const { handler } = createApp({ db, trust: { nhtsaLive: false } });
    const server = createServer((req, res) => void handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = address && typeof address === "object" ? address.port : 0;
    try {
      const health = await call("http://127.0.0.1:" + port, "/health");
      expect(health.status).toBe(503);
      expect(health.json).toMatchObject({ ok: false, app: "DealDesk" });
      const api = await call("http://127.0.0.1:" + port, "/api/health", { method: "HEAD" });
      expect(api.status).toBe(503);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    }
  });

  it("serves health, security headers, and a strict page policy", async () => {
    const dir = await mkdtemp(join(tmpdir(), "hunt-web-"));
    await writeFile(join(dir, "index.html"), "<!doctype html><title>Hunt</title>");
    const base = await boot(dir);
    const health = await call(base, "/health");
    expect(health.status).toBe(200);
    expect(health.json).toMatchObject({ ok: true, app: "DealDesk", mode: { database: "embedded" } });
    const home = await fetch(base + "/");
    expect(home.headers.get("x-content-type-options")).toBe("nosniff");
    expect(home.headers.get("x-frame-options")).toBeNull();
    expect(home.headers.get("content-security-policy")).toContain("frame-ancestors 'self' https:");
    expect(home.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(home.headers.get("content-security-policy")).not.toContain("unsafe-inline");
    const privacy = await fetch(base + "/privacy");
    const csp = privacy.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("nonce-");
    expect(csp).not.toContain("unsafe-inline");
    await writeFile(join(dir, "..", "secret.txt"), "SECRETFILE");
    const outside = await fetch(base + "/%2e%2e/secret.txt");
    expect(outside.status).toBe(404);
    expect(await outside.text()).not.toContain("SECRETFILE");
    const passwd = await fetch(base + "/etc/passwd");
    expect(await passwd.text()).not.toContain("root:");
  });

  it("escapes a public listing and does not treat a script as a link", async () => {
    const base = await boot();
    const signup = await call(base, "/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email: "prod-one@example.com", password: "hunt-desk-1", displayName: "Prod" }),
    });
    const title = "</h1><script>alert(1)</script>";
    const listing = await call(base, "/api/listings", {
      method: "POST",
      cookie: signup.cookie,
      body: JSON.stringify({
        title, ask: 100, floor: 80, condition: "Used", description: "A <b>bike</b>",
        location: "Sample City", published: true,
      }),
    });
    expect(listing.status).toBe(201);
    const page = await call(base, "/l/" + String(listing.json?.id));
    expect(page.status).toBe(200);
    expect(page.text).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(page.text).not.toContain("<script>alert(1)</script>");
    expect(page.text).not.toContain("<b>bike</b>");
    expect(safeAppHref("javascript:alert(1)")).toBeUndefined();
    expect(safeAppHref("/l/lst_1")).toBe("/l/lst_1");
  });
});

describe("private addresses", () => {
  it("recognizes loopback and RFC1918 peers", () => {
    expect(isPrivateAddress("127.0.0.1")).toBe(true);
    expect(isPrivateAddress("::ffff:10.0.0.8")).toBe(true);
    expect(isPrivateAddress("8.8.8.8")).toBe(false);
  });
});

describe("built files are not secrets", () => {
  it("does not read a sibling of the static root", async () => {
    const parent = await mkdtemp(join(tmpdir(), "hunt-root-"));
    const root = join(parent, "dist");
    await writeFile(join(parent, "secret.txt"), "SECRETFILE");
    const { mkdir } = await import("node:fs/promises");
    await mkdir(root);
    await writeFile(join(root, "index.html"), "home");
    expect(resolveStaticFile(root, "/../secret.txt")).toBeNull();
    expect(await readFile(join(parent, "secret.txt"), "utf8")).toBe("SECRETFILE");
  });
});
