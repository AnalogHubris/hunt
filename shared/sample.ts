import { placeholderPhoto } from "./placeholder.js";
import type { FeedCard, Hunt, Vehicle } from "./types.js";

/** Check-digit-valid, year code J (2018 or 1988). A sample, not a vehicle DealDesk researched. */
export const SAMPLE_VIN = "2HGFC2F72JH500001";

const DETAIL = "Fictional sample. DealDesk did not fetch this from any website, and it is not a real seller.";

function vehicle(partial: Partial<Vehicle> & Pick<Vehicle, "year" | "make" | "model">): Vehicle {
  return { titleStatus: "unknown", ...partial };
}

function card(partial: Partial<FeedCard> & Pick<FeedCard, "id" | "title" | "summary" | "flags">): FeedCard {
  return {
    kind: "candidate",
    source: "Sample (fictional)",
    sourceDetail: DETAIL,
    photos: [
      ["Front", 18],
      ["Side", 152],
      ["Cabin", 210],
      ["Detail", 42],
    ].map(([view, hue], index) => ({
      src: placeholderPhoto(String(view), Number(hue), index + 1),
      alt: partial.title + " " + view,
      placeholder: true,
    })),
    stage: "shortlist",
    decision: "new",
    label: "sample",
    labelNote: "Fictional sample card.",
    comms: [],
    deletedAt: null,
    postedAt: partial.postedAt,
    ...partial,
  };
}

/** One clearly labeled sample hunt. Nothing here is a real listing or a real person. */
export function buildSampleHunt(id: string, now: string): Hunt {
  return {
    id,
    side: "buy",
    title: "Sample: 2018 Honda Civic under $15,000",
    forWho: "",
    criteria: ["Honda Civic", "Around 2018", "Clean title preferred", "Under $15,000", "Within about 100 miles"],
    ceiling: 15000,
    radius: "About 100 miles of wherever you are",
    query: { keywords: "", categories: ["Cars"], sources: ["Sample"], active: true },
    stage: "shortlist",
    createdAt: now,
    updatedAt: now,
    label: "sample",
    labelNote: "Fictional sample hunt. These are not real listings or real people. Delete it whenever you want.",
    approvals: [],
    timeline: [{ at: now, text: "Sample hunt added. Every card is made up." }],
    cards: [
      card({
        id: id + "-fair",
        title: "2018 Honda Civic EX",
        price: 11400,
        location: "Sample City",
        summary: "A made-up private-party Civic with a clean title, one owner in the story, and service records that exist only in this sample.",
        flags: [],
        vehicle: vehicle({ year: 2018, make: "Honda", model: "Civic", trim: "EX", miles: 64000, vin: SAMPLE_VIN, titleStatus: "clean" }),
        postedAt: now,
      }),
      card({
        id: id + "-brand",
        title: "2017 Honda Civic, salvage title",
        price: 6400,
        location: "Sample City",
        summary: "Fictional card so you can see a title-brand flag. The seller in this story says the title is salvage.",
        flags: ["Salvage title disclosed."],
        vehicle: vehicle({ year: 2017, make: "Honda", model: "Civic", miles: 98000, titleStatus: "salvage" }),
        postedAt: now,
      }),
      card({
        id: id + "-bait",
        title: "2019 Honda Civic, must go today",
        price: 2900,
        location: "Somewhere remote",
        summary: "Fictional bait. The pasted text says they are out of town and want a deposit and a shipper. Pass it.",
        flags: ["Price is far under the value sketch. Classic bait pattern.", "Deposit, shipping, or out-of-town language. Do not pay before you see the vehicle and the title."],
        vehicle: vehicle({ year: 2019, make: "Honda", model: "Civic", miles: 40000, titleStatus: "unknown" }),
        postedAt: now,
      }),
    ],
  };
}
