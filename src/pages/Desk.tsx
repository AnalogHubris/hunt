import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../api.js";
import { Dialog } from "../components/Dialog.js";
import { EbaySheet } from "../components/EbaySheet.js";
import { FeedbackForm } from "../components/FeedbackForm.js";
import { FeedCardView, type CardActions } from "../components/FeedCard.js";
import { ThemeToggle } from "../components/ThemeToggle.js";
import { IconChevron } from "../components/Icons.js";
import { Mark } from "../components/Mark.js";
import { Tools } from "../components/Tools.js";
import { Tracker } from "../components/Tracker.js";
import { dealCards } from "../../shared/listingFormat.js";
import { usd } from "../../shared/format.js";
import type { AppState, Deal, FeedCard, Hunt, Listing, PublicUser, Side } from "../../shared/types.js";
import { go } from "../router.js";

type Filter = "all" | "new" | "chase" | "pass";
type DialogName = "hunt" | "listing" | "paste" | "account" | "tools" | "ebay" | "feedback" | null;
type NavId = "feed" | "hunts" | "sell" | "saved";

export function Desk() {
  const [me, setMe] = useState<PublicUser | null>(null);
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState("");
  const pull = useCallback(async () => {
    const [user, next] = await Promise.all([api.me(), api.state()]);
    setMe(user);
    setState(next);
    setError("");
  }, []);
  const load = useCallback(async () => {
    try {
      await pull();
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) { go("/signin"); return; }
      setError(reason instanceof Error ? reason.message : "Could not load your desk");
    }
  }, [pull]);
  useEffect(() => { void load(); }, [load]);
  if (error) {
    return <div className="app"><p className="error" role="alert">{error}</p><button type="button" className="btn" onClick={() => void load()}>Try again</button></div>;
  }
  if (!me || !state) return <div className="app"><p role="status">Loading your desk…</p></div>;
  return <DeskScreen me={me} initial={state} refresh={pull} />;
}

const UNDO_MS = 6000;

export function DeskScreen({ me, initial, refresh }: { me: PublicUser; initial: AppState; refresh: () => Promise<void> }) {
  const [state, setState] = useState(initial);
  const [side, setSide] = useState<Side>(initial.hunts.length || !initial.listings.length ? "buy" : "sell");
  const [active, setActive] = useState<Record<Side, string>>({ buy: "", sell: "" });
  const [filter, setFilter] = useState<Filter>("new");
  const [nav, setNav] = useState<NavId>("feed");
  const [cursor, setCursor] = useState(0);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [toolCard, setToolCard] = useState<FeedCard | undefined>();
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const timer = useRef<number>(0);
  const toastRef = useRef(toast);
  toastRef.current = toast;
  useEffect(() => setState(initial), [initial]);

  const deals = side === "buy" ? state.hunts.filter((hunt) => hunt.query?.active !== false) : state.listings;
  const deal = deals.find((item) => item.id === active[side]) ?? deals[0];
  const editing = state.hunts.find((hunt) => hunt.id === editingId) ?? null;
  const visible = deal ? dealCards(deal).filter((card) => (filter === "all" || card.decision === filter) && matchesSearch(deal, card)) : [];
  const index = Math.min(cursor, Math.max(visible.length - 1, 0));
  const card = visible[index];

  function show(text: string, undo?: () => void) {
    window.clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = window.setTimeout(() => setToast(null), UNDO_MS);
  }

  function mutate(cardId: string, fn: (card: FeedCard) => FeedCard) {
    setState((current) => ({
      ...current,
      hunts: current.hunts.map((hunt) => hunt.id === deal?.id ? { ...hunt, cards: hunt.cards.map((item) => item.id === cardId ? fn(item) : item) } : hunt),
      listings: current.listings.map((listing) => listing.id === deal?.id ? { ...listing, cards: listing.cards.map((item) => item.id === cardId ? fn(item) : item) } : listing),
    }));
  }

  const dealId = deal?.id;
  const actions: CardActions = {
    onKeep: (item) => {
      if (!dealId) return;
      const stage = item.stage === "brainstorm" ? "shortlist" : item.stage;
      mutate(item.id, (current) => ({ ...current, decision: "chase", stage }));
      void api.patchCard(dealId, item.id, { decision: "chase", stage }).catch(() => {
        mutate(item.id, (current) => ({ ...current, decision: item.decision, stage: item.stage }));
        show("Could not keep " + item.title);
      });
      show("Saved " + item.title);
    },
    onPass: (item) => {
      if (!dealId) return;
      const previous = item.decision;
      mutate(item.id, (current) => ({ ...current, decision: "pass" }));
      void api.patchCard(dealId, item.id, { decision: "pass" }).catch(() => {
        mutate(item.id, (current) => ({ ...current, decision: previous }));
        show("Could not pass " + item.title);
      });
      show("Passed " + item.title, () => {
        mutate(item.id, (current) => ({ ...current, decision: previous }));
        void api.patchCard(dealId, item.id, { decision: previous }).catch(() => show("Could not undo"));
      });
    },
    onDelete: (item) => {
      if (!dealId) return;
      const at = new Date().toISOString();
      mutate(item.id, (current) => ({ ...current, deletedAt: at }));
      void api.deleteCard(dealId, item.id).catch(() => {
        mutate(item.id, (current) => ({ ...current, deletedAt: null }));
        show("Could not remove " + item.title);
      });
      show("Removed " + item.title, () => {
        mutate(item.id, (current) => ({ ...current, deletedAt: null }));
        void api.restoreCard(dealId, item.id).catch(() => show("Could not undo"));
      });
    },
    onDetails: (item) => { setToolCard(item); setDialog("tools"); },
    onHand: (item) => {
      if (!dealId) return;
      void api.requestApproval(dealId, "Look at " + item.title + " yourself", item.id).then(async () => {
        try { await refresh(); } catch { /* the hand-off is saved */ }
      }).catch(() => show("Could not save that for you"));
      show("Saved for your decision");
    },
    onShare: (item) => {
      const line = [item.title, item.price !== undefined ? usd(item.price) : "", item.source, item.location].filter(Boolean).join(" · ");
      const write = navigator.clipboard?.writeText(line);
      if (!write) { show("Could not copy"); return; }
      void write.then(() => show("Copied a public line"), () => show("Could not copy"));
    },
  };

  function goNav(next: NavId) {
    setNav(next);
    setCursor(0);
    if (next === "sell") { setSide("sell"); setFilter("new"); return; }
    setSide("buy");
    setFilter(next === "saved" ? "chase" : "new");
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
      if (!card || dialog) return;
      const key = event.key.toLowerCase();
      if (key === "k") { event.preventDefault(); (side === "buy" ? actions.onKeep : actions.onHand)(card); }
      if (key === "p") { event.preventDefault(); actions.onPass(card); }
      if (key === "x") { event.preventDefault(); actions.onDelete(card); }
      if (key === "z" && toastRef.current?.undo) { event.preventDefault(); toastRef.current.undo(); setToast(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function reload() {
    setReloading(true);
    try {
      await refresh();
      show("Up to date");
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) { go("/signin"); return; }
      show("Could not reload. Your desk is unchanged.");
    } finally {
      setReloading(false);
    }
  }

  async function saveSearch(hunt: Hunt, body: Record<string, unknown>) {
    setBusy(true);
    setFormError("");
    try {
      await api.patchDeal(hunt.id, body);
      try { await refresh(); } catch { /* the search is saved; the next reload can catch up */ }
      show("Saved search");
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function deleteSearch(hunt: Hunt) {
    setState((current) => ({ ...current, hunts: current.hunts.filter((item) => item.id !== hunt.id) }));
    setEditingId(null);
    try {
      await api.deleteDeal(hunt.id);
    } catch {
      setState((current) => ({ ...current, hunts: current.hunts.some((item) => item.id === hunt.id) ? current.hunts : [hunt, ...current.hunts] }));
      show("Could not delete " + hunt.title);
      return;
    }
    show("Deleted " + hunt.title, () => {
      setState((current) => ({ ...current, hunts: current.hunts.some((item) => item.id === hunt.id) ? current.hunts : [hunt, ...current.hunts] }));
      void api.restoreHunt(hunt).then(async () => {
        try { await refresh(); } catch { /* restored on the server */ }
      }).catch(() => {
        setState((current) => ({ ...current, hunts: current.hunts.filter((item) => item.id !== hunt.id) }));
        show("Could not undo");
      });
    });
  }

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setFormError("");
    try {
      await fn();
      setDialog(null);
      try { await refresh(); } catch { show("Saved, but the desk could not refresh"); }
    }
    catch (reason) { setFormError(reason instanceof Error ? reason.message : "Could not save"); }
    finally { setBusy(false); }
  }

  const empty = state.hunts.length + state.listings.length === 0;
  const openCreate = () => { setFormError(""); setDialog(side === "buy" ? "hunt" : "listing"); };
  const shareHref = deal && deal.side === "sell" && deal.published ? "/l/" + deal.id : card?.sourceUrl;
  return (
    <div className={"shell nav-" + nav}>
      <a className="skip" href="#content">Skip to content</a>
      <nav className="chrome" aria-label="Primary">
        <a className="brand brand-rail" href="/" onClick={(event) => { event.preventDefault(); go("/"); }}><Mark /><span className="brand-name">DealDesk</span></a>
        <NavButtons nav={nav} onNav={goNav} />
        <div className="chrome-foot">
          <ThemeToggle />
          <button type="button" className="btn" onClick={() => setDialog("feedback")}>Feedback</button>
          <button type="button" className="btn btn-signal" onClick={openCreate}>{side === "buy" ? "New hunt" : "New listing"}</button>
          <button type="button" className="btn" onClick={() => { setFormError(""); setDialog("account"); }}>Account</button>
        </div>
      </nav>
      <div className="stage">
      <header className="topbar">
        <div className="top-row">
          <a className="brand" href="/" onClick={(event) => { event.preventDefault(); go("/"); }}><Mark /><span className="brand-name">DealDesk</span></a>
          <div className="top-actions">
            <button type="button" className="btn btn-signal" onClick={openCreate}>{side === "buy" ? "New hunt" : "New listing"}</button>
            <button type="button" className="btn" onClick={() => { setFormError(""); setDialog("account"); }}>Account</button>
          </div>
        </div>
        <div className="top-tools">
          <ThemeToggle />
          <button type="button" className="btn" onClick={() => setDialog("feedback")}>Feedback</button>
        </div>
      </header>

      {empty ? (
        <main id="content" className="onboarding">
          <p className="kicker">Your desk is empty</p>
          <h1>What do you want to do?</h1>
          <div className="split">
            <button type="button" className="panel choice" onClick={() => setDialog("hunt")}><h2>Start a hunt</h2><p>Describe what you want to buy and the most you will pay.</p></button>
            <button type="button" className="panel choice" onClick={() => setDialog("listing")}><h2>Sell something</h2><p>Write a listing. Publish a page when you are ready.</p></button>
            <button type="button" className="panel choice" onClick={() => void run(() => api.loadSample())}><h2>Load a sample hunt</h2><p>Fictional 2018 Civic cards. Not real people or real ads. Delete it any time.</p></button>
          </div>
        </main>
      ) : (
        <main id="content" className="layout">
          <div className="feed-col">
            <div className="stories">
              <div className="stories-modes" role="tablist" aria-label="Buy or sell">
                <button type="button" role="tab" className={side === "buy" ? "hunt-chip on" : "hunt-chip"} aria-selected={side === "buy"} onClick={() => { setSide("buy"); setFilter("new"); setCursor(0); setNav("feed"); }}>
                  <span className="hunt-dot" aria-hidden="true" />
                  Buy
                  <span className="hunt-count">{state.hunts.length}</span>
                </button>
                <button type="button" role="tab" className={side === "sell" ? "hunt-chip on" : "hunt-chip"} aria-selected={side === "sell"} onClick={() => { setSide("sell"); setFilter("new"); setCursor(0); setNav("sell"); }}>
                  <span className="hunt-dot" aria-hidden="true" />
                  Sell
                  <span className="hunt-count">{state.listings.length}</span>
                </button>
              </div>
              <div className="switcher" role="tablist" aria-label={side === "buy" ? "Your hunts" : "Your listings"}>
                {deals.map((item) => (
                  <button key={item.id} type="button" className={deal && item.id === deal.id ? "hunt-chip on" : "hunt-chip"} aria-pressed={!!deal && item.id === deal.id} onClick={() => { setActive({ ...active, [side]: item.id }); setCursor(0); }}>
                    <span className="hunt-dot" aria-hidden="true" />
                    <span className="hunt-label">{item.label === "sample" ? "Sample" : item.title}</span>
                  </button>
                ))}
                {deal?.side === "buy" && <button type="button" className="hunt-chip" onClick={() => setEditingId(deal.id)}>Edit</button>}
              </div>
            </div>
            {nav === "hunts" && (
              <div className="search-list" aria-label="Saved searches">
                {state.hunts.map((hunt) => (
                  <button key={hunt.id} type="button" className="btn" onClick={() => { setSide("buy"); setEditingId(hunt.id); setActive({ ...active, buy: hunt.id }); }}>
                    {hunt.query?.active === false ? "Paused · " : ""}{hunt.title}
                  </button>
                ))}
                {state.hunts.length === 0 && <p>No saved searches.</p>}
              </div>
            )}
            {editing && (
              <SearchEditor hunt={editing} busy={busy} error={formError} onSave={(body) => void saveSearch(editing, body)} onDelete={() => void deleteSearch(editing)} onClose={() => setEditingId(null)} />
            )}
            {deal ? (
              <>
                {deal.labelNote && <p className={"banner banner-" + deal.label}>{deal.labelNote}</p>}
                {deal.approvals.filter((item) => item.status === "pending").map((item) => (
                  <div key={item.id} className="approval">
                    <p><strong>Your decision:</strong> {item.action}</p>
                    <button type="button" className="btn btn-pine" onClick={() => void run(() => api.decide(deal.id, item.id, "approved"))}>Approve</button>
                    <button type="button" className="btn" onClick={() => void run(() => api.decide(deal.id, item.id, "declined"))}>Decline</button>
                  </div>
                ))}
                <section className="feed" aria-label="Feed">
                  <div className="feed-head">
                    <h2>{side === "buy" ? "Candidates" : "Messages"}</h2>
                    <button type="button" className="btn reload" aria-busy={reloading} disabled={reloading} onClick={() => void reload()}>{reloading ? "Reloading…" : "Reload"}</button>
                    {card && (
                      <div className="queue">
                        <button type="button" className="icon-btn" aria-label="Previous card" onClick={() => setCursor(Math.max(index - 1, 0))} disabled={index === 0}><IconChevron dir="left" /></button>
                        <span>{index + 1} of {visible.length}</span>
                        <button type="button" className="icon-btn" aria-label="Next card" onClick={() => setCursor(Math.min(index + 1, visible.length - 1))} disabled={index >= visible.length - 1}><IconChevron dir="right" /></button>
                      </div>
                    )}
                    <div className="filters" role="group" aria-label="Filter">
                      {(["new", "chase", "pass", "all"] as const).map((item) => (
                        <button key={item} type="button" className={filter === item ? "chip on" : "chip"} aria-pressed={filter === item} onClick={() => { setFilter(item); setCursor(0); setNav(item === "chase" ? "saved" : nav); }}>{{ new: "New", chase: "Kept", pass: "Passed", all: "All" }[item]}</button>
                      ))}
                    </div>
                  </div>
                  {!card && (
                    <div className="empty">
                      <p>{side === "buy" ? "Nothing in this pile." : "No messages yet. Share the page when you want inquiries to land here. DealDesk will not reply for you."}</p>
                      {side === "buy" && <button type="button" className="btn btn-signal" onClick={() => setDialog("paste")}>Paste a candidate</button>}
                      {filter !== "all" && dealCards(deal).length > 0 && <button type="button" className="btn" onClick={() => setFilter("all")}>Show all</button>}
                    </div>
                  )}
                  {card && <FeedCardView card={card} side={side} actions={actions} shareHref={shareHref} />}
                </section>
              </>
            ) : (
              <div className="empty pane-empty">
                <h1>{side === "buy" ? "No hunts yet" : "Nothing for sale yet"}</h1>
                <p>{side === "buy" ? "Start a hunt when you know what you want and the most you will pay." : "Write a listing. The share page stays off until you publish it."}</p>
                <button type="button" className="btn btn-signal" onClick={openCreate}>{side === "buy" ? "Start a hunt" : "Sell something"}</button>
              </div>
            )}
          </div>
          {deal && (
            <aside className="side">
              <Tracker side={side} stage={deal.stage} onStage={(stage) => void run(() => api.patchDeal(deal.id, { stage }))} context={contextFor(deal)} />
              <DealPanel deal={deal} onPaste={() => setDialog("paste")} onTools={() => { setToolCard(undefined); setDialog("tools"); }} onEbay={() => setDialog("ebay")} onDelete={() => void run(() => api.deleteDeal(deal.id))} onEdit={() => setEditingId(deal.id)} />
              <p className="meta keys">Keys: K save, P pass, X remove, Z undo. Swipe moves photos, not the card.</p>
            </aside>
          )}
        </main>
      )}
      </div>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span>{toast.text}</span>
          {toast.undo && <button type="button" className="btn btn-pine" onClick={() => { toast.undo?.(); setToast(null); }}>Undo</button>}
        </div>
      )}

      {dialog === "hunt" && <Dialog title="Start a hunt" onClose={() => setDialog(null)}><HuntForm busy={busy} error={formError} onSubmit={(body) => void run(() => api.createHunt(body))} /></Dialog>}
      {dialog === "listing" && <Dialog title="Sell something" onClose={() => setDialog(null)}><ListingForm busy={busy} error={formError} onSubmit={(body) => void run(() => api.createListing(body))} /></Dialog>}
      {dialog === "paste" && deal && <Dialog title="Paste a candidate" onClose={() => setDialog(null)}><PasteForm busy={busy} error={formError} onSubmit={(body) => void run(() => api.addCard(deal.id, body))} /></Dialog>}
      {dialog === "account" && <Dialog title="Account" onClose={() => setDialog(null)}><Account me={me} hasSample={state.hunts.some((hunt) => hunt.label === "sample")} error={formError} onSample={() => void run(() => api.loadSample())} onFeedback={() => setDialog("feedback")} onSignOut={() => void api.logout().then(() => go("/"))} /></Dialog>}
      {dialog === "feedback" && (
        <Dialog title="Feedback" onClose={() => setDialog(null)}>
          <FeedbackForm contactDefault={me.email} onDone={() => { setDialog(null); show("Thanks. Your note is saved."); }} />
        </Dialog>
      )}
      {dialog === "ebay" && deal?.side === "sell" && (
        <Dialog title="List on eBay" onClose={() => setDialog(null)}>
          <EbaySheet listing={deal} />
        </Dialog>
      )}
      {dialog === "tools" && deal && (
        <Dialog title={toolCard?.title ?? deal.title} onClose={() => setDialog(null)}>
          <Tools deal={deal} card={toolCard} onChanged={refresh} />
        </Dialog>
      )}
    </div>
  );
}

function NavButtons({ nav, onNav }: { nav: NavId; onNav: (next: NavId) => void }) {
  const items: { id: NavId; label: string }[] = [
    { id: "feed", label: "Feed" },
    { id: "hunts", label: "Hunts" },
    { id: "sell", label: "Sell" },
    { id: "saved", label: "Saved" },
  ];
  return (
    <div className="nav-items">
      {items.map((item) => (
        <button key={item.id} type="button" className={nav === item.id ? "nav-item on" : "nav-item"} aria-current={nav === item.id ? "page" : undefined} onClick={() => onNav(item.id)}>
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

function matchesSearch(deal: Deal, card: FeedCard): boolean {
  if (deal.side !== "buy") return true;
  const hunt = deal as Hunt;
  const query = hunt.query;
  if (query?.keywords) {
    const hay = (card.title + " " + card.summary + " " + (card.source ?? "")).toLowerCase();
    if (!hay.includes(query.keywords.toLowerCase())) return false;
  }
  if (query?.minPrice !== undefined && card.price !== undefined && card.price < query.minPrice) return false;
  if (card.price !== undefined && card.price > hunt.ceiling) return false;
  return true;
}

function contextFor(deal: Deal): string[] {
  if (deal.side === "buy") {
    const hunt = deal as Hunt;
    return [dealCards(hunt).filter((card) => card.decision === "new").length + " new", hunt.cards.filter((card) => card.decision === "chase" && !card.deletedAt).length + " kept", "Private ceiling " + usd(hunt.ceiling), hunt.radius];
  }
  const listing = deal as Listing;
  return ["Asking " + usd(listing.ask), "Private floor " + usd(listing.floor) + " — not on the share page", listing.published ? "Share page is public" : "Share page is off"];
}

function DealPanel({ deal, onPaste, onTools, onEbay, onDelete, onEdit }: { deal: Deal; onPaste: () => void; onTools: () => void; onEbay: () => void; onDelete: () => void; onEdit: () => void }) {
  if (deal.side === "buy") {
    const hunt = deal as Hunt;
    return (
      <section className="panel">
        <h2>{hunt.title}</h2>
        <p className="private">Private ceiling {usd(hunt.ceiling)}. Only you see this.</p>
        <ul>{hunt.criteria.map((item) => <li key={item}>{item}</li>)}</ul>
        <p className="meta">{hunt.radius}</p>
        <button type="button" className="btn btn-signal" onClick={onPaste}>Paste a candidate</button>
        <button type="button" className="btn" onClick={onEdit}>Edit search</button>
        <button type="button" className="btn btn-danger" onClick={onDelete}>Delete hunt</button>
      </section>
    );
  }
  const listing = deal as Listing;
  return (
    <section className="panel">
      <h2>{listing.title}</h2>
      <p className="price">{usd(listing.ask)}</p>
      <p className="private">Private floor {usd(listing.floor)}. This number is not on the share page and not in listing.json.</p>
      <p>{listing.description}</p>
      <p className="meta">{listing.location} · {listing.condition}</p>
      <button type="button" className="btn btn-signal" onClick={onEbay}>List on eBay</button>
      <button type="button" className="btn" onClick={onTools}>Listing tools</button>
      <button type="button" className="btn" onClick={onPaste}>Paste a message</button>
      {listing.published && <a className="btn" href={"/l/" + listing.id} target="_blank" rel="noopener noreferrer">Public page</a>}
      <button type="button" className="btn btn-danger" onClick={onDelete}>Delete listing</button>
    </section>
  );
}

function HuntForm({ onSubmit, busy, error }: { onSubmit: (body: unknown) => void; busy: boolean; error: string }) {
  const [title, setTitle] = useState("");
  const [criteria, setCriteria] = useState("");
  const [ceiling, setCeiling] = useState("");
  const [radius, setRadius] = useState("");
  const [forWho, setForWho] = useState("");
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSubmit({ title, criteria, ceiling: Number(ceiling), radius, forWho }); }}>
      <label className="field"><span>Title</span><input required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="2016–2019 truck under $25,000" /></label>
      <label className="field"><span>What you want</span><textarea required rows={4} value={criteria} onChange={(event) => setCriteria(event.target.value)} placeholder={"One wish per line"} /></label>
      <label className="field"><span>Private ceiling</span><input required inputMode="numeric" value={ceiling} onChange={(event) => setCeiling(event.target.value)} /><small>The most you will pay. Never exported.</small></label>
      <label className="field"><span>How far</span><input required value={radius} onChange={(event) => setRadius(event.target.value)} placeholder="150 miles" /></label>
      <label className="field"><span>Private note</span><input value={forWho} onChange={(event) => setForWho(event.target.value)} /><small>Optional. Not exported.</small></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-signal" type="submit" disabled={busy}>{busy ? "Saving…" : "Open hunt"}</button>
    </form>
  );
}

function ListingForm({ onSubmit, busy, error }: { onSubmit: (body: unknown) => void; busy: boolean; error: string }) {
  const [title, setTitle] = useState("");
  const [ask, setAsk] = useState("");
  const [floor, setFloor] = useState("");
  const [condition, setCondition] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [highlights, setHighlights] = useState("");
  const [year, setYear] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [miles, setMiles] = useState("");
  const [vin, setVin] = useState("");
  const [titleStatus, setTitleStatus] = useState("unknown");
  const [published, setPublished] = useState(false);
  const [local, setLocal] = useState(true);
  const [ebay, setEbay] = useState(false);
  const vehicle = year || make || model || vin ? { year: Number(year), make, model, miles: miles ? Number(miles) : undefined, vin: vin || undefined, titleStatus } : undefined;
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSubmit({ title, ask: Number(ask), floor: Number(floor), condition, description, location, highlights, published, vehicle, sellOn: [local ? "local" : "", ebay ? "ebay" : ""].filter(Boolean) }); }}>
      <label className="field"><span>Title</span><input required value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <div className="grid-2">
        <label className="field"><span>Asking price</span><input required inputMode="numeric" value={ask} onChange={(event) => setAsk(event.target.value)} /></label>
        <label className="field"><span>Private floor</span><input required inputMode="numeric" value={floor} onChange={(event) => setFloor(event.target.value)} /><small>Never shown publicly.</small></label>
      </div>
      <label className="field"><span>Condition</span><input required value={condition} onChange={(event) => setCondition(event.target.value)} /></label>
      <label className="field"><span>Description</span><textarea required rows={4} value={description} onChange={(event) => setDescription(event.target.value)} /><small>This text is public if you publish. Leave out your phone, street address, and floor.</small></label>
      <label className="field"><span>Location</span><input required value={location} onChange={(event) => setLocation(event.target.value)} placeholder="City and state" /></label>
      <label className="field"><span>Highlights</span><textarea rows={3} value={highlights} onChange={(event) => setHighlights(event.target.value)} placeholder="One per line" /></label>
      <fieldset className="check">
        <legend>Vehicle, optional</legend>
        <div className="grid-2">
          <label className="field"><span>Year</span><input inputMode="numeric" value={year} onChange={(event) => setYear(event.target.value)} /></label>
          <label className="field"><span>Make</span><input value={make} onChange={(event) => setMake(event.target.value)} /></label>
          <label className="field"><span>Model</span><input value={model} onChange={(event) => setModel(event.target.value)} /></label>
          <label className="field"><span>Miles</span><input inputMode="numeric" value={miles} onChange={(event) => setMiles(event.target.value)} /></label>
          <label className="field"><span>VIN</span><input value={vin} onChange={(event) => setVin(event.target.value)} spellCheck={false} /></label>
          <label className="field"><span>Title</span>
            <select value={titleStatus} onChange={(event) => setTitleStatus(event.target.value)}>
              <option value="unknown">Unknown</option><option value="clean">Clean</option><option value="rebuilt">Rebuilt</option><option value="salvage">Salvage</option><option value="none">None</option>
            </select>
          </label>
        </div>
      </fieldset>
      <fieldset className="check">
        <legend>Where you might sell</legend>
        <label className="check-line"><input type="checkbox" checked={local} onChange={(event) => setLocal(event.target.checked)} /> Local classifieds</label>
        <label className="check-line"><input type="checkbox" checked={ebay} onChange={(event) => setEbay(event.target.checked)} /> eBay</label>
      </fieldset>
      <label className="check-line"><input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} /> Publish the share page now</label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-signal" type="submit" disabled={busy}>{busy ? "Saving…" : "Save listing"}</button>
    </form>
  );
}

function PasteForm({ onSubmit, busy, error }: { onSubmit: (body: unknown) => void; busy: boolean; error: string }) {
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [location, setLocation] = useState("");
  const [source, setSource] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [summary, setSummary] = useState("");
  const [year, setYear] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [vin, setVin] = useState("");
  const [miles, setMiles] = useState("");
  const [titleStatus, setTitleStatus] = useState("unknown");
  const vehicle = year || make || model || vin ? { year: Number(year), make, model, vin: vin || undefined, miles: miles ? Number(miles) : undefined, titleStatus } : undefined;
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSubmit({ title, price: price ? Number(price) : undefined, location, source, sourceUrl, summary, vehicle }); }}>
      <p className="meta">DealDesk will not open this link or scrape the site. The card will say you pasted it.</p>
      <label className="field"><span>Title</span><input required value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="field"><span>Price</span><input inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
      <label className="field"><span>Where you saw it</span><input required value={source} onChange={(event) => setSource(event.target.value)} placeholder="Craigslist, a friend, a sign" /></label>
      <label className="field"><span>Link, optional</span><input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://" /></label>
      <label className="field"><span>Location</span><input value={location} onChange={(event) => setLocation(event.target.value)} /></label>
      <label className="field"><span>Notes or the ad text</span><textarea required rows={4} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
      <div className="grid-2">
        <label className="field"><span>Year</span><input inputMode="numeric" value={year} onChange={(event) => setYear(event.target.value)} /></label>
        <label className="field"><span>Make</span><input value={make} onChange={(event) => setMake(event.target.value)} /></label>
        <label className="field"><span>Model</span><input value={model} onChange={(event) => setModel(event.target.value)} /></label>
        <label className="field"><span>Miles</span><input inputMode="numeric" value={miles} onChange={(event) => setMiles(event.target.value)} /></label>
        <label className="field"><span>VIN</span><input value={vin} onChange={(event) => setVin(event.target.value)} spellCheck={false} /></label>
        <label className="field"><span>Title</span>
          <select value={titleStatus} onChange={(event) => setTitleStatus(event.target.value)}>
            <option value="unknown">Unknown</option><option value="clean">Clean</option><option value="rebuilt">Rebuilt</option><option value="salvage">Salvage</option>
          </select>
        </label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-signal" type="submit" disabled={busy}>{busy ? "Saving…" : "Add to the pile"}</button>
    </form>
  );
}

function SearchEditor({ hunt, busy, error, onSave, onDelete, onClose }: { hunt: Hunt; busy: boolean; error: string; onSave: (body: Record<string, unknown>) => void; onDelete: () => void; onClose: () => void }) {
  const query = hunt.query;
  const [title, setTitle] = useState(hunt.title);
  const [keywords, setKeywords] = useState(query?.keywords ?? "");
  const [criteria, setCriteria] = useState(hunt.criteria.join("\n"));
  const [minPrice, setMinPrice] = useState(query?.minPrice ? String(query.minPrice) : "");
  const [ceiling, setCeiling] = useState(String(hunt.ceiling));
  const [radius, setRadius] = useState(hunt.radius);
  const [categories, setCategories] = useState(query?.categories.join(", ") ?? "");
  const [sources, setSources] = useState(query?.sources.join(", ") ?? "");
  const [active, setActive] = useState(query?.active !== false);
  useEffect(() => {
    setTitle(hunt.title);
    setKeywords(hunt.query?.keywords ?? "");
    setCriteria(hunt.criteria.join("\n"));
    setMinPrice(hunt.query?.minPrice ? String(hunt.query.minPrice) : "");
    setCeiling(String(hunt.ceiling));
    setRadius(hunt.radius);
    setCategories(hunt.query?.categories.join(", ") ?? "");
    setSources(hunt.query?.sources.join(", ") ?? "");
    setActive(hunt.query?.active !== false);
  }, [hunt]);
  return (
    <form className="search-editor" aria-label={"Edit " + hunt.title} onSubmit={(event) => {
      event.preventDefault();
      onSave({ title, keywords, criteria, minPrice: minPrice ? Number(minPrice) : "", ceiling: Number(ceiling), radius, categories, sources, active });
    }}>
      <label className="field"><span>Title</span><input required value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="field"><span>Keywords</span><input value={keywords} onChange={(event) => setKeywords(event.target.value)} placeholder="civic, clean title" /></label>
      <label className="field"><span>What you want</span><textarea required rows={3} value={criteria} onChange={(event) => setCriteria(event.target.value)} /></label>
      <div className="row">
        <label className="field"><span>Min price</span><input inputMode="numeric" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} /></label>
        <label className="field"><span>Max price</span><input required inputMode="numeric" value={ceiling} onChange={(event) => setCeiling(event.target.value)} /></label>
      </div>
      <label className="field"><span>Location and radius</span><input required value={radius} onChange={(event) => setRadius(event.target.value)} /></label>
      <label className="field"><span>Categories</span><input value={categories} onChange={(event) => setCategories(event.target.value)} placeholder="Cars, trucks" /></label>
      <label className="field"><span>Sources</span><input value={sources} onChange={(event) => setSources(event.target.value)} placeholder="Craigslist, a friend" /></label>
      <label className="check-line"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Active</label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="share">
        <button className="btn btn-signal" type="submit" disabled={busy}>{busy ? "Saving…" : "Save search"}</button>
        <button className="btn btn-danger" type="button" onClick={onDelete}>Delete search</button>
        <button className="btn" type="button" onClick={onClose}>Close</button>
      </div>
    </form>
  );
}

function Account({ me, hasSample, error, onSample, onFeedback, onSignOut }: { me: PublicUser; hasSample: boolean; error: string; onSample: () => void; onFeedback: () => void; onSignOut: () => void }) {
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState(error);
  const [sent, setSent] = useState<{ id: string; kind: string; note: string }[]>([]);
  useEffect(() => {
    void api.feedbackList().then((result) => setSent(result.items), () => setSent([]));
  }, []);
  async function download() {
    const data = await api.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "hunt-export.json"; link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div>
      <p>{me.displayName}<br /><span className="meta">{me.email}</span></p>
      <ThemeToggle />
      <div className="share">
        <button type="button" className="btn" onClick={onFeedback}>Feedback</button>
        <button type="button" className="btn" onClick={() => void download()}>Export my data</button>
        {!hasSample && <button type="button" className="btn" onClick={onSample}>Load sample hunt</button>}
        <a className="btn" href="/privacy">Privacy</a>
        <a className="btn" href="/terms">Terms</a>
        <button type="button" className="btn" onClick={onSignOut}>Sign out</button>
      </div>
      <p className="meta">The export leaves out your ceiling, floor, and notes on purpose.</p>
      {sent.length > 0 && (
        <ul className="feedback-log" aria-label="Your feedback">
          {sent.map((item) => <li key={item.id}><strong>{item.kind === "bug" ? "Bug / issue" : item.kind === "general" ? "General feedback" : "Feature request"}</strong>{item.note}</li>)}
        </ul>
      )}
      <label className="field"><span>Delete account</span><input value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Type DELETE" /></label>
      <button type="button" className="btn btn-danger" disabled={confirm !== "DELETE"} onClick={() => void api.deleteAccount().then(() => go("/"), (reason: Error) => setMessage(reason.message))}>Delete everything</button>
      {message && <p className="error" role="alert">{message}</p>}
    </div>
  );
}
