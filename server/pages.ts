import { FORMAT_PAGE, PRIVACY, TERMS, type LegalSection } from "../shared/legal.js";
import { LISTING_FORMAT, validateOpenListing, type OpenListing } from "../shared/listingFormat.js";
import { brandLink, page, type RenderedPage } from "./html.js";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

function sections(list: LegalSection[]): string {
  return list.map((s) => "<h2 id=\"" + esc(s.id) + "\">" + esc(s.heading) + "</h2>" + s.paragraphs.map((p) => "<p>" + esc(p) + "</p>").join("")).join("");
}

function frame(title: string, description: string, inner: string): RenderedPage {
  return page({
    title: title + " · DealDesk",
    description,
    body: "<header>" + brandLink() + "<nav class=\"meta\"><a href=\"/privacy\">Privacy</a> · <a href=\"/terms\">Terms</a> · <a href=\"/format\">listing.json</a></nav></header><main>" + inner + "</main><footer>DealDesk stores your private ceiling and floor in your account only.</footer>",
  });
}

export function renderPrivacy(): RenderedPage {
  return frame("Privacy", "What DealDesk stores, what stays on your desk, and what a published listing shows.", "<h1>Privacy</h1>" + sections(PRIVACY));
}

export function renderTerms(): RenderedPage {
  return frame("Terms", "DealDesk is a buy and sell classifieds desk for your own hunts and listings. It is not a dealer, and it does not make the deal.", "<h1>Terms</h1>" + sections(TERMS));
}

export function renderFormat(): RenderedPage {
  const example: OpenListing = {
    format: LISTING_FORMAT,
    id: "example-bicycle",
    kind: "for-sale",
    title: "City bicycle, 54 cm",
    price: { amount: 240, currency: "USD", negotiable: true },
    condition: "Used, rides well",
    description: "Fictional example. A steel city bicycle with a rear rack. This file is documentation, not a listing anyone is selling.",
    highlights: ["54 cm", "Rear rack"],
    includes: ["Pump"],
    location: "Sample City",
    photos: [],
    channels: [],
    agent: { contact: "/api/agent/inquiry", policy: ["Price is agreed by the owner."], acceptsOffersVia: "POST /api/agent/inquiry" },
    updatedAt: "2026-12-15T00:00:00.000Z",
  };
  if (validateOpenListing(example).length) throw new Error("example listing is invalid");
  return frame(
    "listing.json",
    FORMAT_PAGE.lede,
    "<h1>" + esc(FORMAT_PAGE.title) + "</h1><p>" + esc(FORMAT_PAGE.lede) + "</p>" +
      FORMAT_PAGE.paragraphs.map((p) => "<p>" + esc(p) + "</p>").join("") +
      "<p><a href=\"/schema/open-listing-v1.json\">JSON Schema</a></p><h2>Example</h2><pre>" + esc(JSON.stringify(example, null, 2)) + "</pre>",
  );
}

export function renderMissing(): RenderedPage {
  return frame("Not public", "This link is not a public listing.", "<h1>This link is not a public listing</h1><p>It may be unpublished, or the address may be wrong. Unpublished listings stay on the owner's desk.</p><p><a href=\"/\">DealDesk home</a></p>");
}
