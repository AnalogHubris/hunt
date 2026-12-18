/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { placeholderPhoto } from "../shared/placeholder.js";
import type { AppState, FeedCard, Hunt, Listing, PublicUser } from "../shared/types.js";
import { ErrorBoundary } from "../src/components/ErrorBoundary.js";
import { Auth } from "../src/pages/Auth.js";
import { DeskScreen } from "../src/pages/Desk.js";
import { Landing } from "../src/pages/Landing.js";
import { preferredTheme } from "../src/theme.js";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Sign in required" }), {
    status: 401,
    headers: { "content-type": "application/json" },
  })));
});

const me: PublicUser = { id: "usr_test", email: "buyer-one@example.com", displayName: "Buyer One", createdAt: "2026-01-01T00:00:00.000Z" };

function card(partial: Partial<FeedCard> & Pick<FeedCard, "id" | "title">): FeedCard {
  return {
    kind: "candidate",
    price: 11400,
    location: "Sample City",
    source: "Sample (fictional)",
    sourceDetail: "Fictional sample. DealDesk did not fetch this from any website.",
    summary: "A made-up car.",
    photos: [1, 2].map((n) => ({ src: placeholderPhoto(partial.title, n, n), alt: partial.title + " " + n, placeholder: true })),
    stage: "brainstorm",
    decision: "new",
    label: "sample",
    flags: [],
    comms: [],
    deletedAt: null,
    ...partial,
  };
}

function hunt(): Hunt {
  return {
    id: "hnt_test", side: "buy", title: "Sample: 2018 Honda Civic under $15,000", forWho: "",
    criteria: ["Honda Civic"], ceiling: 15000, radius: "100 miles", stage: "brainstorm",
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", label: "sample",
    labelNote: "Fictional sample. Delete it any time.",
    approvals: [], timeline: [],
    cards: [card({ id: "c1", title: "Fair Civic" }), card({ id: "c2", title: "Other Civic", price: 9900 })],
  };
}

const empty: AppState = { version: 1, hunts: [], listings: [], notes: [] };

describe("landing and signup", () => {
  it("explains the product without fake counts or leftover prototype listings", async () => {
    render(<Landing />);
    expect(await screen.findByRole("heading", { name: /Keep the hunt/ })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Privacy" }).every((link) => link.getAttribute("href") === "/privacy")).toBe(true);
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/does not scrape/i);
    expect(text).toMatch(/no reviews/i);
    expect(text).not.toMatch(/\d[\d,]*\s+(users|reviews|customers)/i);
    expect(text).not.toMatch(/testimonial/i);
    expect(text).not.toMatch(/ETM|82638437/);
  });

  it("labels the account fields", () => {
    render(<Auth mode="up" />);
    expect(screen.getByLabelText("Name")).toBeRequired();
    expect(screen.getByLabelText("Email")).toBeRequired();
    expect(screen.getByLabelText(/Password/)).toBeRequired();
  });
});

describe("recovery", () => {
  it("shows a reload screen instead of a blank page", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    function Boom(): ReactNode {
      throw new Error("render failed");
    }
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(screen.getByRole("heading", { name: "DealDesk hit a snag" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload DealDesk" })).toBeInTheDocument();
  });
});

describe("desk", () => {
  it("starts empty and offers a labeled sample", () => {
    render(<DeskScreen me={me} initial={empty} refresh={async () => {}} />);
    expect(screen.getByRole("heading", { name: "What do you want to do?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Load a sample hunt/ })).toBeInTheDocument();
    expect(screen.getByText(/Fictional/)).toBeInTheDocument();
  });

  it("shows one card at a time, names the source, and ignores a sideways drag", () => {
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [hunt()], listings: [], notes: [] }} refresh={async () => {}} />);
    expect(screen.getByRole("article", { name: "Fair Civic" })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Other Civic" })).not.toBeInTheDocument();
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
    expect(screen.getByText(/Sample \(fictional\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Brainstorm/ })).toHaveAttribute("aria-current", "step");

    fireEvent.click(screen.getByRole("button", { name: "Next card" }));
    expect(screen.getByRole("article", { name: "Other Civic" })).toBeInTheDocument();
    expect(screen.getByText("2 of 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previous card" }));

    const img = screen.getByRole("img", { name: /Fair Civic 1/ });
    fireEvent.touchStart(img, { touches: [{ clientX: 20, clientY: 20 }] });
    fireEvent.touchMove(img, { touches: [{ clientX: 240, clientY: 20 }] });
    fireEvent.touchEnd(img);
    expect(screen.getByRole("article", { name: "Fair Civic" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    const strip = document.querySelector(".photo-strip");
    expect(strip).toBeTruthy();
    Object.defineProperty(strip, "clientWidth", { value: 320 });
    Object.defineProperty(strip, "scrollLeft", { value: 320, writable: true });
    fireEvent.scroll(strip!);
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Fair Civic" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next photo" }));
    expect(screen.getByText("1 / 2")).toBeInTheDocument();

    const photos = screen.getByLabelText("Photos");
    fireEvent.keyDown(photos, { key: "ArrowRight" });
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    class MousePointerEvent extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: MouseEventInit & { pointerType?: string }) {
        super(type, init);
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    act(() => {
      photos.dispatchEvent(new MousePointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "mouse", button: 0, clientX: 240 }));
      photos.dispatchEvent(new MousePointerEvent("pointerup", { bubbles: true, cancelable: true, pointerType: "mouse", button: 0, clientX: 20 }));
    });
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Fair Civic" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("saves a card from the heart and removes it with undo", () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })));
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [hunt()], listings: [], notes: [] }} refresh={async () => {}} />);
    const save = screen.getByRole("button", { name: "Save Fair Civic" });
    expect(save).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(save);
    expect(screen.getByRole("status")).toHaveTextContent(/Saved Fair Civic/);
    fireEvent.click(screen.getByRole("button", { name: "Kept" }));
    expect(screen.getByRole("button", { name: "Save Fair Civic" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Remove Fair Civic" }));
    expect(screen.queryByRole("article", { name: "Fair Civic" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Removed Fair Civic/);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("article", { name: "Fair Civic" })).toBeInTheDocument();
  });

  it("reloads the desk and says when it is current", async () => {
    const refresh = vi.fn(async () => {});
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [hunt()], listings: [], notes: [] }} refresh={refresh} />);
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(screen.getByRole("button", { name: "Reloading…" })).toBeDisabled();
    expect(await screen.findByRole("status")).toHaveTextContent(/Up to date/);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("keeps the current desk when reload fails", async () => {
    const refresh = vi.fn(async () => { throw new Error("Desk unavailable"); });
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [hunt()], listings: [], notes: [] }} refresh={refresh} />);
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/Could not reload. Your desk is unchanged/);
    expect(screen.getByRole("article", { name: "Fair Civic" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeEnabled();
  });

  it("shows a validation error when a search cannot be saved", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Min price cannot be above the max price" }), {
      status: 400,
      headers: { "content-type": "application/json" },
    })));
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [hunt()], listings: [], notes: [] }} refresh={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Min price"), { target: { value: "90000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save search" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Min price cannot be above the max price/);
    expect(screen.getByRole("button", { name: "Sample" })).toBeInTheDocument();
  });

  it("explains an empty pile after every card is removed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })));
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [hunt()], listings: [], notes: [] }} refresh={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Fair Civic" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove Other Civic" }));
    expect(await screen.findByText(/Nothing in this pile/)).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("edits a saved search and deletes it with undo", async () => {
    const calls: { url: string; method: string; body: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method ?? "GET", body: String(init?.body ?? "") });
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    }));
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [hunt()], listings: [], notes: [] }} refresh={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const title = screen.getByLabelText("Title");
    fireEvent.change(title, { target: { value: "Civic under 12" } });
    fireEvent.change(screen.getByLabelText("Keywords"), { target: { value: "clean title" } });
    fireEvent.click(screen.getByRole("button", { name: "Save search" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/Saved search/);
    const patch = calls.find((item) => item.method === "PATCH");
    expect(patch?.url).toContain("/api/deals/hnt_test");
    expect(patch?.body).toContain("Civic under 12");
    expect(patch?.body).toContain("clean title");

    fireEvent.click(screen.getByRole("button", { name: "Delete search" }));
    expect(screen.queryByRole("button", { name: "Sample" })).not.toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent(/Deleted Sample: 2018 Honda Civic/);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("button", { name: "Sample" })).toBeInTheDocument();
    const restore = calls.find((item) => item.method === "POST" && item.url.includes("/api/hunts/restore"));
    expect(restore?.body).toContain("hnt_test");
  });

  it("keeps a paused search out of the buy pills", () => {
    const paused = hunt();
    paused.query = { keywords: "Fair", categories: ["Cars"], sources: [], active: false };
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [paused], listings: [], notes: [] }} refresh={async () => {}} />);
    expect(screen.queryByRole("button", { name: "Sample" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hunts" }));
    expect(screen.getByRole("button", { name: /Paused · Sample: 2018/ })).toBeInTheDocument();
  });

  it("saves a dark theme choice", () => {
    localStorage.clear();
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [hunt()], listings: [], notes: [] }} refresh={async () => {}} />);
    const dark = screen.getAllByRole("button", { name: "Dark" })[0];
    fireEvent.click(dark);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("hunt-theme")).toBe("dark");
    expect(screen.getAllByRole("button", { name: "Dark" }).every((button) => button.getAttribute("aria-pressed") === "true")).toBe(true);
    fireEvent.click(screen.getAllByRole("button", { name: "Light" })[0]);
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("follows a dark system preference until the person chooses", () => {
    localStorage.clear();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("dark"), media: query }));
    expect(preferredTheme()).toBe("dark");
    localStorage.setItem("hunt-theme", "light");
    expect(preferredTheme()).toBe("light");
  });

  it("sends a feature note and confirms it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "fbk_1", ok: true }), { status: 201, headers: { "content-type": "application/json" } })));
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [hunt()], listings: [], notes: [] }} refresh={async () => {}} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Feedback" })[0]);
    fireEvent.click(screen.getByRole("radio", { name: "Bug / issue" }));
    expect(screen.getByText(/0 \/ 2,000/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Note/), { target: { value: "Reload should stay this simple" } });
    expect(screen.getByText(/30 \/ 2,000/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/Thanks. Your note is saved/);
  });

  it("drafts an eBay listing from the sell tab without claiming it posted", async () => {
    render(<DeskScreen me={me} initial={{ version: 1, hunts: [], listings: [listing()], notes: [] }} refresh={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "List on eBay" }));
    expect(screen.getByText(/does not post to eBay/i)).toBeInTheDocument();
    expect(screen.getByText("Checking eBay…")).toBeInTheDocument();
    expect(await screen.findByText("Ready for eBay")).toBeInTheDocument();
    expect(screen.getByText(/\/ 80/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open eBay" })).toHaveAttribute("href", "https://www.ebay.com/sl/sell");
    expect(document.body.textContent).not.toMatch(/posted to eBay/i);
  });
});

function listing(): Listing {
  return {
    id: "lst_test", side: "sell", title: "City bicycle", ask: 400, floor: 250,
    condition: "Used, rides well", description: "A fictional bicycle for the sell desk.",
    highlights: ["Steel frame"], includes: [], location: "Sample City",
    photos: [{ src: placeholderPhoto("City bicycle", 20, 1), alt: "City bicycle", placeholder: true }],
    channels: [], stage: "brainstorm", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
    label: "owner", published: false, cards: [], approvals: [], timeline: [], valueSnapshots: [],
  };
}
