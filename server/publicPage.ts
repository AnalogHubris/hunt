import { usd } from "../shared/format.js";
import type { OpenListing } from "../shared/listingFormat.js";
import { safeHttpUrl } from "../shared/safeUrl.js";
import { brandLink, page, type RenderedPage } from "./html.js";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

function safeImg(url: string): boolean {
  return url.startsWith("https://") || url.startsWith("data:image/svg+xml");
}

export function renderPublicPage(listing: OpenListing, pageUrl: string, jsonUrl: string): RenderedPage {
  const price = listing.price ? usd(listing.price.amount) : "";
  const description = [price, listing.location, listing.description].filter(Boolean).join(" · ").slice(0, 180);
  const photo = listing.photos.find((p) => safeImg(p.url));
  const item = listing.item;
  const facts = item ? [item.year, item.make, item.model, item.trim, item.miles !== undefined ? item.miles.toLocaleString("en-US") + " miles" : "", item.titleStatus ? item.titleStatus + " title" : ""].filter(Boolean).join(" · ") : "";
  const initial = esc((listing.title.trim().charAt(0) || "H").toUpperCase());
  const body = "<header>" + brandLink() + "<p class=\"stamp\">Public listing</p></header><main><article class=\"post\">" +
    "<div class=\"post-head\"><span class=\"avatar\" aria-hidden=\"true\">" + initial + "</span><div class=\"post-id\"><strong>Seller</strong><span>" + esc([listing.location, listing.condition].filter(Boolean).join(" · ") || "Public listing") + "</span></div>" +
    (price ? "<p class=\"price\">" + esc(price) + "</p>" : "") + "</div>" +
    (photo ? "<div class=\"photo-wrap\"><img class=\"hero\" src=\"" + esc(photo.url) + "\" alt=\"" + esc(photo.alt) + "\">" + (photo.placeholder ? "<p class=\"stamp\">Placeholder photo</p>" : "") + "</div>" : "<div class=\"photo-wrap empty\"><p class=\"stamp\">No photo yet</p></div>") +
    "<div class=\"post-body\"><h1>" + esc(listing.title) + "</h1>" +
    (facts ? "<p class=\"meta\">" + esc(facts) + "</p>" : "") +
    "<p>" + esc(listing.description) + "</p>" +
    (listing.highlights.length ? "<p>" + listing.highlights.map((h) => "<span class=\"chip\">" + esc(h) + "</span>").join("") + "</p>" : "") +
    (listing.includes.length ? "<p><strong>Includes</strong> " + esc(listing.includes.join(", ")) + "</p>" : "") +
    (listing.channels.length ? "<p><strong>Also noted at</strong> " + listing.channels.map((c) => {
      const href = c.url ? safeHttpUrl(c.url) : undefined;
      return href ? "<a href=\"" + esc(href) + "\" rel=\"noopener noreferrer\">" + esc(c.platform) + "</a>" : esc(c.platform);
    }).join(" · ") + "</p>" : "") +
    "<h2>How this listing works</h2><ul>" + listing.agent.policy.map((p) => "<li>" + esc(p) + "</li>").join("") + "</ul>" +
    "<p class=\"note\">This page shows public fields only. The seller's private floor is not here. Machines can read <a href=\"" + esc(jsonUrl) + "\">listing.json</a> (open-listing/v1).</p>" +
    "</div></article></main><footer><a href=\"/\">What is DealDesk?</a> · <a href=\"/privacy\">Privacy</a> · <a href=\"/format\">The format</a></footer>";
  return page({
    title: listing.title + (price ? " · " + price : "") + " · DealDesk",
    description,
    url: pageUrl,
    image: photo && photo.url.startsWith("https://") ? photo.url : undefined,
    ogType: "product",
    extraHead: "<link rel=\"alternate\" type=\"application/json\" title=\"open-listing/v1\" href=\"" + esc(jsonUrl) + "\">",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "Product",
      name: listing.title,
      description: listing.description,
      offers: listing.price ? { "@type": "Offer", price: listing.price.amount, priceCurrency: "USD", availability: "https://schema.org/InStock" } : undefined,
    },
    body,
  });
}
