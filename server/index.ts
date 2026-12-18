import { createServer } from "node:http";
import { resolve } from "node:path";
import { createApp } from "./app.js";
import { migrate, openDatabase, redactSecrets } from "./db.js";
import { listenConfig, listenTarget } from "./listen.js";

let port = 5180;
let host = "0.0.0.0";
try {
  ({ port, host } = listenConfig());
} catch (error) {
  console.error(error instanceof Error ? error.message : "Invalid listen address");
  process.exit(1);
}

let db;
try {
  db = await openDatabase();
  await migrate(db);
} catch (error) {
  const message = error instanceof Error ? error.stack ?? error.message : "unknown error";
  console.error("DealDesk could not open its database.");
  console.error(redactSecrets(message));
  process.exit(1);
}

const { handler } = createApp({
  db,
  publicBaseUrl: process.env.PUBLIC_BASE_URL,
  staticDir: resolve(process.env.HUNT_STATIC ?? "dist"),
  trust: { nhtsaLive: process.env.HUNT_LIVE_NHTSA !== "0" },
});
const server = createServer((req, res) => {
  void handler(req, res);
});
server.requestTimeout = 30_000;
server.headersTimeout = 20_000;
server.keepAliveTimeout = 5_000;
server.on("error", (error) => {
  console.error("DealDesk could not listen on " + host + ":" + port);
  console.error(error instanceof Error ? error.message : error);
  void db.close().finally(() => process.exit(1));
});
const target = listenTarget({ port, host });
const listening = () => console.log("DealDesk listening on port " + String(port));
if (target.host === undefined) server.listen(target.port, listening);
else server.listen(target.port, target.host, listening);

const stop = () => {
  server.close(() => {
    void db.close().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
process.on("unhandledRejection", (error) => {
  const message = error instanceof Error ? error.stack ?? error.message : "unknown error";
  console.error(redactSecrets(message));
});
