import { spawn } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FLOOR = "424242";
const CEILING = "868686";

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : 0;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

async function call(base, path, init = {}) {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (init.cookie) headers.set("cookie", init.cookie);
  const response = await fetch(base + path, { ...init, headers });
  const set = response.headers.getSetCookie?.() ?? [];
  const raw = set.find((item) => item.startsWith("hunt_session=")) ?? "";
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: response.status, json, text, cookie: raw.split(";")[0] };
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

async function sourceMaps(dir) {
  const found = [];
  async function walk(current) {
    let entries = [];
    try { entries = await readdir(current, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.name.endsWith(".map")) found.push(path);
    }
  }
  await walk(dir);
  return found;
}

const dir = await mkdtemp(join(tmpdir(), "hunt-smoke-"));
const port = await freePort();
const base = "http://127.0.0.1:" + port;
const child = spawn(process.execPath, ["build/server/server/index.js"], {
  env: {
    ...process.env,
    HOST: "127.0.0.1",
    PORT: String(port),
    NODE_ENV: "production",
    HUNT_PG_DIR: dir,
    HUNT_LIVE_NHTSA: "0",
    HUNT_SCRYPT_N: "1024",
    PUBLIC_BASE_URL: base,
    TRUST_PROXY: "0",
    DATABASE_URL: "",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (chunk) => { log += chunk; });
child.stderr.on("data", (chunk) => { log += chunk; });

try {
  let health = null;
  for (let i = 0; i < 40; i++) {
    try {
      health = await call(base, "/api/health");
      if (health.status === 200) break;
    } catch { /* server still starting */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert(health?.status === 200 && health.json?.ok === true && health.json?.mode?.database === "embedded", "health check failed\n" + log);
  assert(log.includes("embedded database"), "production without DATABASE_URL should warn and keep serving\n" + log);
  const rootHealth = await call(base, "/health");
  assert(rootHealth.status === 200 && rootHealth.json?.ok === true, "/health failed");
  const headers = await fetch(base + "/");
  const headerText = await headers.text();
  assert(headers.status === 200 && headerText.includes("DealDesk"), "home page missing");
  assert(headers.headers.get("x-content-type-options") === "nosniff", "nosniff missing");
  assert(headers.headers.get("x-frame-options") == null, "X-Frame-Options DENY blanks the preview iframe");
  const csp = headers.headers.get("content-security-policy") ?? "";
  assert(csp.includes("frame-ancestors 'self' https:"), "preview parents must be allowed to frame the app: " + csp);
  assert(csp.includes("script-src 'self'") && !csp.includes("unsafe-inline") && !csp.includes("unsafe-eval"), "home CSP is too loose: " + csp);
  const maps = [...await sourceMaps("dist"), ...await sourceMaps("build")];
  assert(maps.length === 0, "production output shipped source maps: " + maps.join(", "));
  const privacyPage = await fetch(base + "/privacy");
  const privacyCsp = privacyPage.headers.get("content-security-policy") ?? "";
  assert(privacyPage.status === 200 && privacyCsp.includes("nonce-") && !privacyCsp.includes("unsafe-inline"), "legal page CSP is too loose");
  await privacyPage.text();

  const ada = await call(base, "/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email: "smoke-one@example.com", password: "hunt-desk-1", displayName: "Smoke One" }),
  });
  assert(ada.status === 201 && ada.cookie, "signup failed " + ada.status + " " + ada.text);
  const bea = await call(base, "/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({ email: "smoke-two@example.com", password: "hunt-desk-1", displayName: "Smoke Two" }),
  });
  assert(bea.status === 201, "second signup failed");

  const hunt = await call(base, "/api/hunts", {
    method: "POST", cookie: ada.cookie,
    body: JSON.stringify({ title: "Smoke hunt", criteria: "One bicycle", ceiling: Number(CEILING), radius: "5 miles", forWho: "SECRETNOTE" }),
  });
  assert(hunt.status === 201, "hunt create failed " + hunt.text);

  const listing = await call(base, "/api/listings", {
    method: "POST", cookie: ada.cookie,
    body: JSON.stringify({
      title: "Smoke bicycle", ask: 500000, floor: Number(FLOOR), condition: "Used",
      description: "A bicycle created by the smoke test.", location: "Sample City", published: true,
    }),
  });
  assert(listing.status === 201, "listing create failed " + listing.text);
  const id = listing.json.id;

  const page = await call(base, "/l/" + id);
  assert(page.status === 200 && page.text.includes("Smoke bicycle"), "share page missing");
  assert(!page.text.includes(FLOOR) && !page.text.includes(CEILING) && !page.text.includes("SECRETNOTE"), "share page leaked a private field");

  const file = await call(base, "/api/listings/" + id + "/listing.json");
  assert(file.status === 200 && file.json.format === "open-listing/v1", "listing.json missing");
  assert(!file.text.includes(FLOOR) && !/"floor"\s*:/.test(file.text) && !/"ceiling"\s*:/.test(file.text), "listing.json leaked a private field");

  const exported = await call(base, "/api/export", { cookie: ada.cookie });
  assert(exported.status === 200 && exported.json.format === "hunt-account-export/v1", "export failed");
  assert(!exported.text.includes(FLOOR) && !exported.text.includes(CEILING) && !exported.text.includes("SECRETNOTE"), "export leaked a private field");

  const peek = await call(base, "/api/deals/" + id, { cookie: bea.cookie });
  assert(peek.status === 404, "user B could read user A's listing");

  const privacy = await call(base, "/privacy");
  const terms = await call(base, "/terms");
  assert(privacy.status === 200 && terms.status === 200, "legal pages missing");
  console.log("smoke ok " + base);
} finally {
  child.kill("SIGTERM");
  await new Promise((resolve) => child.once("exit", resolve));
  await rm(dir, { recursive: true, force: true });
}
