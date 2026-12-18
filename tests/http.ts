import { createServer, type Server } from "node:http";
import { createApp, type AppOptions } from "../server/app.js";
import { createMemoryDb, migrate, type Db } from "../server/db.js";

export interface Running {
  base: string;
  db: Db;
  close: () => Promise<void>;
}

export async function startApp(rate?: AppOptions["rate"]): Promise<Running> {
  const db = await createMemoryDb();
  await migrate(db);
  const { handler } = createApp({
    db,
    publicBaseUrl: "http://hunt.test",
    trust: { nhtsaLive: false },
    rate: rate ?? {
      auth: { limit: 40, windowMs: 60_000 },
      write: { limit: 80, windowMs: 60_000 },
      public: { limit: 80, windowMs: 60_000 },
    },
  });
  const server: Server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : 0;
  return {
    base: "http://127.0.0.1:" + port,
    db,
    close: () => new Promise<void>((resolve, reject) => {
      server.close((err) => err ? reject(err) : resolve());
    }).then(() => db.close()),
  };
}

export interface Reply {
  status: number;
  json: Record<string, unknown> | null;
  text: string;
  cookie: string;
}

export async function call(base: string, path: string, init: RequestInit & { cookie?: string } = {}): Promise<Reply> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (init.cookie) headers.set("cookie", init.cookie);
  const response = await fetch(base + path, { ...init, headers });
  const set = response.headers.getSetCookie?.() ?? [];
  const raw = set.find((item) => item.startsWith("hunt_session=")) ?? response.headers.get("set-cookie") ?? "";
  const cookie = raw.split(";")[0];
  const text = await response.text();
  let json: Record<string, unknown> | null = null;
  if (text) {
    try { json = JSON.parse(text) as Record<string, unknown>; } catch { json = null; }
  }
  return { status: response.status, json, text, cookie: cookie.includes("=") ? cookie : "" };
}
