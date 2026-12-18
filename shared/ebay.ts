import type { Listing } from "./types.js";

export const EBAY_SELL_URL = "https://www.ebay.com/sl/sell";

export type EbayCondition = "New" | "Open box" | "Used" | "For parts";
export type EbayFulfillment = "Shipping" | "Local pickup";

export interface EbaySpecific {
  name: string;
  value: string;
}

export interface EbayDraft {
  title: string;
  price: number;
  bestOffer: boolean;
  fulfillment: EbayFulfillment;
  condition: EbayCondition;
  description: string;
  specifics: EbaySpecific[];
}

export function ebayCondition(condition: string): EbayCondition {
  const text = condition.toLowerCase();
  if (/part|salvage|not working|for parts/.test(text)) return "For parts";
  if (/open box/.test(text)) return "Open box";
  if (/\bnew\b/.test(text)) return "New";
  return "Used";
}

export function ebayTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim().slice(0, 80);
}

export function buildEbayDraft(listing: Pick<Listing, "title" | "ask" | "condition" | "description" | "highlights" | "includes" | "location" | "vehicle">): EbayDraft {
  const vehicle = listing.vehicle;
  const specifics: EbaySpecific[] = [];
  if (vehicle) {
    specifics.push({ name: "Year", value: String(vehicle.year) });
    specifics.push({ name: "Make", value: vehicle.make });
    specifics.push({ name: "Model", value: vehicle.model });
    if (vehicle.trim) specifics.push({ name: "Trim", value: vehicle.trim });
    if (vehicle.miles !== undefined) specifics.push({ name: "Mileage", value: vehicle.miles.toLocaleString("en-US") });
    specifics.push({ name: "Title status", value: vehicle.titleStatus });
  }
  specifics.push({ name: "Item location", value: listing.location });
  const lines = [
    listing.description.trim(),
    listing.highlights.length ? "\nHighlights:\n" + listing.highlights.map((item) => "• " + item).join("\n") : "",
    listing.includes.length ? "\nIncludes:\n" + listing.includes.map((item) => "• " + item).join("\n") : "",
    "\nPickup or shipping is chosen in the eBay sell form. DealDesk has not posted this listing.",
  ];
  return {
    title: ebayTitle(listing.title),
    price: listing.ask,
    bestOffer: true,
    fulfillment: "Local pickup",
    condition: ebayCondition(listing.condition),
    description: lines.filter(Boolean).join("\n").trim(),
    specifics,
  };
}

export function ebayDraftText(draft: EbayDraft): string {
  return [
    draft.title,
    "Buy It Now: $" + draft.price.toLocaleString("en-US"),
    "Best Offer: " + (draft.bestOffer ? "Yes" : "No"),
    "Delivery: " + draft.fulfillment,
    "Condition: " + draft.condition,
    "",
    draft.description,
    "",
    "Item specifics",
    ...draft.specifics.map((item) => item.name + ": " + item.value),
  ].join("\n");
}
