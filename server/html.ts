import { randomBytes } from "node:crypto";

const CSS = `
:root { color-scheme: light; --bg:#F7F6F2; --card:#ffffff; --ink:#141413; --soft:#5E5A54; --line:#E7E4DC; --hair:#E7E4DC; --signal:#1F5E4B; }
:root[data-theme="dark"] { color-scheme: dark; --bg:#101412; --card:#1A211E; --ink:#F4F1EA; --soft:#C2BBB0; --line:#3A443F; --hair:#2C3531; --signal:#8FE8C4; }
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) { color-scheme: dark; --bg:#101412; --card:#1A211E; --ink:#F4F1EA; --soft:#C2BBB0; --line:#3A443F; --hair:#2C3531; --signal:#8FE8C4; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
a { color: var(--signal); }
header, main, footer { width: min(680px, calc(100% - 32px)); margin: 0 auto; }
header { display: flex; justify-content: space-between; align-items: center; padding: 16px 0; }
.brand { display: flex; gap: 8px; align-items: center; color: inherit; text-decoration: none; font-weight: 560; letter-spacing: -0.03em; font-size: 22px; font-family: Georgia, "Iowan Old Style", Palatino, serif; }
h1 { font-size: clamp(32px, 5vw, 40px); line-height: 1.15; letter-spacing: -0.03em; margin: 12px 0; }
.post h1 { font-size: 16px; line-height: 1.35; letter-spacing: -0.02em; margin: 0 0 8px; }
h2 { font-size: 15px; margin: 22px 0 8px; }
.price { font-family: Georgia, "Iowan Old Style", Palatino, serif; font-variant-numeric: tabular-nums; font-size: 22px; font-weight: 560; margin: 0; letter-spacing: -0.03em; }
.meta, .note, footer { color: var(--soft); font-size: 13px; }
.post { background: var(--card); border: 1px solid var(--hair); }
.post-head { display: flex; align-items: center; gap: 10px; padding: 10px 12px; }
.avatar { width: 28px; height: 28px; border-radius: 4px; display: grid; place-items: center; border: 1px solid var(--line); background: var(--bg); color: var(--signal); font-weight: 700; flex: 0 0 auto; }
.post-id { min-width: 0; flex: 1; }
.post-id strong, .post-id span { display: block; }
.post-id span { color: var(--soft); font-size: 12px; }
.post-body { padding: 10px 12px 16px; }
img.hero { width: 100%; max-width: 100%; aspect-ratio: 1/1; object-fit: cover; background: var(--card); display: block; }
.chip { display: inline-block; margin: 0 6px 6px 0; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); font-size: 12px; font-weight: 650; }
ul { padding-left: 18px; }
pre { white-space: pre-wrap; word-break: break-word; background: #0f0f0f; color: #fafafa; padding: 14px; border-radius: 8px; font-size: 12px; }
.stamp { font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--soft); font-weight: 700; }
.photo-wrap { position: relative; }
.photo-wrap .stamp { position: absolute; left: 12px; top: 12px; background: color-mix(in srgb, var(--bg) 92%, transparent); color: var(--ink); border-radius: 999px; padding: 4px 8px; }
.photo-wrap.empty { aspect-ratio: 1/1; background: var(--card); display: grid; place-items: center; }
.photo-wrap.empty .stamp { position: static; }
footer { padding: 28px 0 40px; }
@media (max-width: 520px) {
  header, main, footer { width: min(100% - 0px, 680px); }
  header, footer { padding-left: 12px; padding-right: 12px; }
  .post { border-left: 0; border-right: 0; }
}
`;

export interface RenderedPage {
  html: string;
  nonce: string;
}

export function page(opts: { title: string; description: string; url?: string; image?: string; body: string; jsonLd?: unknown; extraHead?: string; ogType?: string }): RenderedPage {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
  const image = opts.image && opts.image.startsWith("https://") ? opts.image : "";
  const nonce = randomBytes(16).toString("base64");
  const html = "<!doctype html><html lang=\"en\"><head><script src=\"/theme.js\"></script><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
    "<title>" + esc(opts.title) + "</title>" +
    "<meta name=\"description\" content=\"" + esc(opts.description) + "\">" +
    "<meta name=\"theme-color\" content=\"#F7F6F2\">" +
    "<link rel=\"icon\" href=\"/favicon.svg\" type=\"image/svg+xml\">" +
    (opts.url ? "<link rel=\"canonical\" href=\"" + esc(opts.url) + "\"><meta property=\"og:url\" content=\"" + esc(opts.url) + "\">" : "") +
    "<meta property=\"og:title\" content=\"" + esc(opts.title) + "\">" +
    "<meta property=\"og:description\" content=\"" + esc(opts.description) + "\">" +
    "<meta property=\"og:type\" content=\"" + esc(opts.ogType ?? "website") + "\"><meta property=\"og:site_name\" content=\"DealDesk\">" +
    (opts.extraHead ?? "") +
    (image ? "<meta property=\"og:image\" content=\"" + esc(image) + "\">" : "") +
    "<meta name=\"twitter:card\" content=\"" + (image ? "summary_large_image" : "summary") + "\">" +
    "<meta name=\"twitter:title\" content=\"" + esc(opts.title) + "\"><meta name=\"twitter:description\" content=\"" + esc(opts.description) + "\">" +
    (opts.jsonLd ? "<script type=\"application/ld+json\" nonce=\"" + nonce + "\">" + JSON.stringify(opts.jsonLd).replace(/</g, "\\u003c") + "</script>" : "") +
    "<style nonce=\"" + nonce + "\">" + CSS + "</style></head><body>" + opts.body + "</body></html>";
  return { html, nonce };
}

export function brandLink(): string {
  return "<a class=\"brand\" href=\"/\">" +
    "<svg width=\"26\" height=\"26\" viewBox=\"0 0 32 32\" aria-hidden=\"true\"><path d=\"M16 2.5 29.5 16 16 29.5 2.5 16Z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\"/><path d=\"M16 7.5v4.2M16 20.3V24.5M7.5 16h4.2M20.3 16H24.5\" stroke=\"currentColor\" stroke-width=\"1.6\"/><circle cx=\"16\" cy=\"16\" r=\"2.2\" fill=\"currentColor\"/></svg>" +
    "DealDesk</a>";
}
