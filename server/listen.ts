export interface ListenConfig {
  port: number;
  host: string;
}

export function listenConfig(env: NodeJS.ProcessEnv = process.env): ListenConfig {
  const raw = env.PORT;
  const port = raw === undefined || raw.trim() === "" ? 5180 : Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer from 1 to 65535");
  }
  const host = env.HOST?.trim() || "0.0.0.0";
  if (!/^[A-Za-z0-9_.:%-]+$/.test(host)) throw new Error("HOST is not a bind address");
  return { port, host };
}
