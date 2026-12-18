import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = new URL("..", import.meta.url).pathname;
const SKIP = new Set(["node_modules", "dist", "build", "data", "coverage", ".git"]);
const NEEDLES = ["ETM RTR", "82638437", "5TFNX4CNXDX028871", "Kid-owned", "St. George", "etm-rtr", "t4-photo", "10948685"];
const SCAN = ["src", "shared", "server", "public", "docs", "schema", "scripts"].map((dir) => join(ROOT, dir));

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.(ts|tsx|js|mjs|json|md|html|css|svg|yml|yaml|txt)$/.test(name)) out.push(path);
  }
  return out;
}

describe("personal seed data", () => {
  it("is not in the repository", () => {
    const hits: string[] = [];
    const paths = [
      ...SCAN.flatMap((dir) => files(dir)),
      ...["README.md", "index.html", "docker-compose.yml"].map((name) => join(ROOT, name)),
    ];
    for (const path of paths) {
      const text = readFileSync(path, "utf8");
      for (const needle of NEEDLES) {
        if (text.includes(needle)) hits.push(relative(ROOT, path) + " contains " + needle);
      }
    }
    expect(hits).toEqual([]);
  });
});
