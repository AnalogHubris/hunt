import { readFileSync } from "node:fs";
import { parseFeedback } from "../shared/validate.js";
import { describe, expect, it } from "vitest";
import { buildEbayDraft, EBAY_SELL_URL, ebayTitle } from "../shared/ebay.js";
import { findPrivateKeys, toAccountExport } from "../shared/export.js";
import { LISTING_SCHEMA, toOpenListing, validateOpenListing } from "../shared/listingFormat.js";
import { buildSampleHunt, SAMPLE_VIN } from "../shared/sample.js";
import { screenMessage } from "../shared/screen.js";
import { shareTargets } from "../shared/share.js";
import { progressPercent, STAGES } from "../shared/stages.js";
import { billOfSaleFor, checklistFor, listStates } from "../shared/states/index.js";
import { DEMO_FLAG_VIN, runTrustCheck } from "../shared/trust.js";
import type { AppState, Listing } from "../shared/types.js";
import { estimatePrivateParty, kbbLink } from "../shared/value.js";
import { computeCheckDigit, decodeModelYears, validateVin } from "../shared/vin.js";

const FORBIDDEN = ["ETM RTR", "82638437", "5TFNX4CNXDX028871", "Kid-owned", "St. George", "etm-rtr"];

describe("VIN", () => {
  it("accepts the sample Civic VIN and rejects a bad check digit", () => {
    const ok = validateVin(SAMPLE_VIN);
    expect(ok.valid).toBe(true);
    expect(ok.checkDigitOk).toBe(true);
    expect(computeCheckDigit(SAMPLE_VIN)).toBe("2");
    expect(decodeModelYears(SAMPLE_VIN)).toContain(2018);
    const bad = validateVin(SAMPLE_VIN.slice(0, 8) + "0" + SAMPLE_VIN.slice(9));
    expect(bad.valid).toBe(false);
    expect(validateVin("IOQBAD").errors.join(" ")).toMatch(/I, O or Q/);
  });
});

describe("trust", () => {
  it("treats the demo VIN as a simulated walk and a normal VIN as unchecked caution", async () => {
    const demo = await runTrustCheck(DEMO_FLAG_VIN, {}, { nhtsaLive: false });
    expect(demo.verdict).toBe("walk");
    expect(demo.demoBanner).toMatch(/simulated/i);
    expect(demo.providers.every((item) => item.mode === "demo")).toBe(true);

    const civic = await runTrustCheck(SAMPLE_VIN, { claimedYear: 2018, titleStatus: "clean" }, { nhtsaLive: false });
    expect(civic.valid).toBe(true);
    expect(civic.verdict).toBe("caution");
    expect(civic.providers.find((item) => item.id === "nicb")?.mode).toBe("not-configured");
    expect(civic.providers.flatMap((item) => item.findings).join(" ")).toMatch(/VINCheck/);
    expect(civic.providers.find((item) => item.id === "title")?.findings.join(" ")).toMatch(/paper title/);
  });

  it("flags a year mismatch, a salvage title, and deposit language", async () => {
    const year = await runTrustCheck(SAMPLE_VIN, { claimedYear: 2010 }, { nhtsaLive: false });
    expect(year.redFlags.join(" ")).toMatch(/2010/);
    const salvage = await runTrustCheck(SAMPLE_VIN, { titleStatus: "salvage" }, { nhtsaLive: false });
    expect(salvage.verdict).toBe("walk");
    const bait = await runTrustCheck(SAMPLE_VIN, { text: "Send a deposit and my shipper will pick it up." }, { nhtsaLive: false });
    expect(bait.verdict).toBe("walk");
  });
});

describe("value", () => {
  it("sketches a supported car, refuses an unknown make, and links out to KBB", () => {
    const civic = estimatePrivateParty({ year: 2018, make: "Honda", model: "Civic", miles: 64000, titleStatus: "clean", asOfYear: 2026 });
    expect(civic.supported).toBe(true);
    expect(civic.mid).toBeGreaterThan(4000);
    expect(civic.mid).toBeLessThan(24000);
    expect(civic.method).toMatch(/Not Kelley Blue Book/);
    const salvage = estimatePrivateParty({ year: 2018, make: "Honda", model: "Civic", miles: 64000, titleStatus: "salvage", asOfYear: 2026 });
    expect(salvage.mid).toBeLessThan(civic.mid);
    const unknown = estimatePrivateParty({ year: 2018, make: "Fictional", model: "Wagon", titleStatus: "clean", asOfYear: 2026 });
    expect(unknown.supported).toBe(false);
    expect(kbbLink({ year: 2018, make: "Honda", model: "Civic" })).toMatch(/^https:\/\/www\.kbb\.com\//);
  });
});

describe("listing format", () => {
  const listing: Listing = {
    id: "lst_example", side: "sell", title: "City bicycle", ask: 240, floor: 424242,
    condition: "Used", description: "Steel frame.", highlights: ["Fenders"], includes: ["Lock"],
    location: "Sample City", photos: [], channels: [{ platform: "Sign on a pole", status: "not posted", updatedAt: "2026-01-01T00:00:00.000Z" }],
    stage: "brainstorm", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    label: "owner", published: false, cards: [], approvals: [], timeline: [], valueSnapshots: [],
  };

  it("omits the private floor and unpublished channels", () => {
    const open = toOpenListing(listing, "http://hunt.test");
    expect(open.price?.amount).toBe(240);
    expect(validateOpenListing(open)).toEqual([]);
    expect(findPrivateKeys(open)).toEqual([]);
    expect(JSON.stringify(open)).not.toContain("424242");
    expect(open.channels).toEqual([]);
    expect(validateOpenListing({ ...open, floor: 1 })).toContain("private field leaked: floor");
  });

  it("matches the published schema file", () => {
    const file = JSON.parse(readFileSync(new URL("../schema/open-listing-v1.json", import.meta.url), "utf8")) as unknown;
    expect(file).toEqual(JSON.parse(JSON.stringify(LISTING_SCHEMA)));
  });
});

describe("account export", () => {
  it("drops ceiling, floor, and the private note", () => {
    const state: AppState = {
      version: 1,
      notes: [{ id: "n", at: "2026-01-01T00:00:00.000Z", dealId: "h", text: "SECRETNOTE", delivery: "queued-local" }],
      hunts: [{
        id: "h", side: "buy", title: "A hunt", forWho: "SECRETNOTE", criteria: ["One bike"], ceiling: 868686,
        query: { keywords: "bike", minPrice: 424242, categories: [], sources: [], active: true },
        radius: "10 miles", stage: "brainstorm", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
        label: "owner", cards: [], approvals: [], timeline: [],
      }],
      listings: [],
    };
    const doc = toAccountExport(state, "http://hunt.test", "2026-01-02T00:00:00.000Z");
    const text = JSON.stringify(doc);
    expect(doc.format).toBe("hunt-account-export/v1");
    expect(findPrivateKeys(doc)).toEqual([]);
    expect(text).not.toContain("868686");
    expect(text).not.toContain("424242");
    expect(text).not.toContain("SECRETNOTE");
    expect(text).not.toContain("minPrice");
  });
});

describe("sample and screening", () => {
  it("builds a fictional sample with a visible source", () => {
    const hunt = buildSampleHunt("hnt_sample", "2026-01-01T00:00:00.000Z");
    expect(hunt.label).toBe("sample");
    expect(hunt.title).toMatch(/Sample/);
    expect(hunt.cards.length).toBeGreaterThan(0);
    for (const card of hunt.cards) {
      expect(card.source).toMatch(/Sample/);
      expect(card.sourceDetail).toMatch(/did not fetch/i);
      expect(card.label).toBe("sample");
      expect(card.photos.length).toBeGreaterThanOrEqual(4);
      expect(new Set(card.photos.map((photo) => photo.src)).size).toBe(card.photos.length);
    }
    const blob = JSON.stringify(hunt);
    for (const needle of FORBIDDEN) expect(blob).not.toContain(needle);
  });

  it("does not put the private floor number in a lowball reason", () => {
    const result = screenMessage("I can do 1000 cash today", 8000, 424242);
    expect(result.screen).toBe("lowball");
    expect(result.reason).not.toContain("424242");
    expect(result.reason).toMatch(/private minimum/);
  });
});

describe("close checklist", () => {
  it("covers Utah paperwork and leaves other states unregistered", () => {
    expect(listStates()).toEqual([{ code: "UT", name: "Utah" }]);
    const sell = checklistFor("UT", "sell", { year: 2018, make: "Honda", model: "Civic", titleStatus: "clean" }, 2026);
    const text = JSON.stringify(sell);
    expect(text).toMatch(/48 hours/);
    expect(text).toMatch(/TC-843/);
    expect(text).toMatch(/TC-891/);
    expect(text).toMatch(/safe-exchange/);
    const ohv = checklistFor("ut", "buy", { year: 2018, make: "Honda", model: "Civic", titleStatus: "clean", ohv: true }, 2026);
    expect(JSON.stringify(ohv)).not.toMatch(/TC-891/);
    expect(checklistFor("CA", "buy", undefined, 2026)).toBeUndefined();
    const sheet = billOfSaleFor("UT", {
      date: "2026-01-01", price: 240, tradeInAllowance: 40,
      vehicle: { year: 2018, make: "Honda", model: "Civic", titleStatus: "clean", vin: SAMPLE_VIN },
      sellerName: "", buyerName: "", sellerAddress: "", buyerAddress: "",
    });
    expect(sheet).toMatch(/TC-843/);
    expect(sheet).toMatch(/\$200/);
  });
});

describe("theme boot and feedback notes", () => {
  it("sets the theme before the app paints and rejects an oversized note", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const boot = readFileSync(new URL("../public/theme.js", import.meta.url), "utf8");
    expect(html.indexOf('src="/theme.js"')).toBeLessThan(html.indexOf("<body"));
    expect(boot).toContain("hunt-theme");
    expect(boot).toContain("prefers-color-scheme: dark");
    expect(parseFeedback({ kind: "feature", note: "Add a map", contact: "" }).kind).toBe("feature");
    expect(() => parseFeedback({ kind: "nope", note: "Hello" })).toThrow(/type/i);
    expect(() => parseFeedback({ kind: "bug", note: "x".repeat(2001) })).toThrow(/too long/i);
  });
});

describe("ebay draft", () => {
  it("keeps the title within 80 characters and never claims a post", () => {
    const listing = {
      title: "City bicycle ".repeat(12),
      ask: 400,
      condition: "Used, rides well",
      description: "A fictional bicycle.",
      highlights: ["Steel frame"],
      includes: ["Lock"],
      location: "Sample City",
    } satisfies Pick<Listing, "title" | "ask" | "condition" | "description" | "highlights" | "includes" | "location">;
    const draft = buildEbayDraft(listing);
    expect(draft.title.length).toBeLessThanOrEqual(80);
    expect(ebayTitle(listing.title)).toBe(draft.title);
    expect(draft.bestOffer).toBe(true);
    expect(EBAY_SELL_URL).toBe("https://www.ebay.com/sl/sell");
    expect(draft.description).toMatch(/has not posted/i);
  });
});

describe("share and progress", () => {
  it("builds share links and a six-step tracker", () => {
    const links = shareTargets("http://hunt.test/l/1", "Bicycle", "In town");
    expect(links.map((item) => item.id)).toEqual(["copy", "sms", "email", "x", "facebook"]);
    expect(STAGES.map((item) => item.label)).toEqual(["Brainstorm", "Shortlist", "Screened", "Meetup", "Your call", "Close"]);
    expect(progressPercent("brainstorm")).toBe(0);
    expect(progressPercent("close")).toBe(100);
  });
});
