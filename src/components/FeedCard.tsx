import { useEffect, useRef, useState } from "react";
import { usd } from "../../shared/format.js";
import { safeAppHref } from "../../shared/safeUrl.js";
import type { FeedCard, Side } from "../../shared/types.js";
import { estimatePrivateParty } from "../../shared/value.js";
import { validateVin } from "../../shared/vin.js";
import { IconChevron } from "./Icons.js";

function Heart({ filled }: { filled: boolean }) {
  return (
    <svg className="heart" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9Z" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

const STAMP: Record<FeedCard["label"], string> = {
  owner: "Yours",
  sample: "Sample",
  pasted: "You pasted this",
  inquiry: "Inquiry",
};

export interface CardActions {
  onKeep: (card: FeedCard) => void;
  onPass: (card: FeedCard) => void;
  onDelete: (card: FeedCard) => void;
  onDetails: (card: FeedCard) => void;
  onHand: (card: FeedCard) => void;
  onShare: (card: FeedCard) => void;
}

function relativeTime(iso?: string): string {
  if (!iso) return "";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + "m";
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + "h";
  const days = Math.round(hours / 24);
  if (days < 7) return days + "d";
  return new Date(then).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function valueDelta(card: FeedCard): string | null {
  if (!card.vehicle || card.price === undefined) return null;
  const estimate = estimatePrivateParty({ ...card.vehicle, asOfYear: new Date().getFullYear() });
  if (!estimate.supported) return null;
  const delta = card.price - estimate.mid;
  if (delta === 0) return "At the value sketch";
  const sign = delta > 0 ? "+" : "−";
  return sign + usd(Math.abs(delta)) + " vs sketch";
}

function vinPill(card: FeedCard): string | null {
  const vin = card.vehicle?.vin;
  if (!vin) return null;
  const check = validateVin(vin);
  return check.checkDigitOk ? "VIN check digit matches" : "VIN check digit does not match";
}

export function FeedCardView({
  card,
  side,
  actions,
  shareHref,
}: {
  card: FeedCard;
  side: Side;
  actions: CardActions;
  shareHref?: string;
}) {
  const [photo, setPhoto] = useState(0);
  const shots = card.photos.length ? card.photos : [];
  const shot = shots[photo] ?? shots[0];
  const strip = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number } | null>(null);
  const step = (delta: number) => {
    const next = shots.length ? (photo + delta + shots.length) % shots.length : 0;
    setPhoto(next);
    const node = strip.current;
    if (node && node.clientWidth && typeof node.scrollTo === "function") node.scrollTo({ left: next * node.clientWidth, behavior: "smooth" });
  };
  useEffect(() => {
    setPhoto(0);
    if (strip.current) strip.current.scrollLeft = 0;
  }, [card.id]);

  const vehicleLine = card.vehicle ? [card.vehicle.year, card.vehicle.make, card.vehicle.model].filter(Boolean).join(" ") : "";
  const specs = [
    vehicleLine && !card.title.toLowerCase().includes(vehicleLine.toLowerCase()) ? vehicleLine : "",
    card.vehicle?.miles !== undefined ? card.vehicle.miles.toLocaleString("en-US") + " mi" : "",
  ].filter(Boolean);
  const saved = card.decision === "chase" || card.decision === "bought" || card.decision === "sold";
  const when = relativeTime(card.postedAt);
  const shareLink = safeAppHref(shareHref);
  const sourceLink = safeAppHref(card.sourceUrl);
  const pills = [
    ...card.flags,
    card.vehicle && card.vehicle.titleStatus !== "unknown" ? card.vehicle.titleStatus + " title" : "",
    vinPill(card) ?? "",
    valueDelta(card) ?? "",
  ].filter(Boolean);
  const initial = (card.source || "H").trim().charAt(0).toUpperCase();

  return (
    <article className={"ticket decision-" + card.decision} aria-label={card.title}>
      <header className="post-head">
        <span className="avatar" aria-hidden="true">{initial}</span>
        <div className="post-id">
          <p className="post-handle">{card.source}</p>
          <p className="post-place">{[card.location, STAMP[card.label]].filter(Boolean).join(" · ")}</p>
        </div>
        {card.price !== undefined && <p className="price-badge">{usd(card.price)}</p>}
      </header>
      <div
        className={shots.length ? "photo" : "photo photo-empty"}
        tabIndex={0}
        aria-label="Photos"
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") { event.preventDefault(); step(1); }
          if (event.key === "ArrowLeft") { event.preventDefault(); step(-1); }
        }}
        onPointerDown={(event) => {
          if (event.pointerType !== "mouse" || event.button !== 0) return;
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest("button")) return;
          drag.current = { x: event.clientX };
          try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* a drag that stays inside the photo still counts */ }
        }}
        onPointerUp={(event) => {
          const start = drag.current;
          drag.current = null;
          if (!start || event.pointerType !== "mouse") return;
          const dx = event.clientX - start.x;
          if (Math.abs(dx) < 48) return;
          step(dx < 0 ? 1 : -1);
        }}
        onPointerCancel={() => { drag.current = null; }}
      >
        {shots.length ? (
          <div
            className="photo-strip"
            ref={strip}
            onScroll={(event) => {
              const node = event.currentTarget;
              const width = node.clientWidth;
              if (width < 1) return;
              const next = Math.max(0, Math.min(shots.length - 1, Math.round(node.scrollLeft / width)));
              setPhoto(next);
            }}
          >
            {shots.map((item, index) => (
              <div className="photo-frame" key={item.src + index}>
                <img src={item.src} alt={item.alt} draggable={false} loading={Math.abs(index - photo) <= 1 ? "eager" : "lazy"} />
              </div>
            ))}
          </div>
        ) : (
          <span className="photo-empty-label">No photo yet</span>
        )}
        {shot?.placeholder && <span className="stamp on-photo">Placeholder photo</span>}
        {shots.length > 1 && (
          <>
            <div className="photo-nav">
              <button type="button" aria-label="Previous photo" onClick={() => step(-1)}><IconChevron dir="left" /></button>
              <button type="button" aria-label="Next photo" onClick={() => step(1)}><IconChevron dir="right" /></button>
            </div>
            <p className="photo-count">{photo + 1} / {shots.length}</p>
            <div className="dots" aria-hidden="true">
              {shots.map((_, index) => <span key={index} className={index === photo ? "on" : ""} />)}
            </div>
          </>
        )}
      </div>
      <div className="ticket-body">
        <div className="actions">
          <button type="button" className={saved ? "act act-heart on" : "act act-heart"} aria-pressed={saved} aria-label={"Save " + card.title} onClick={() => actions.onKeep(card)}>
            <Heart filled={saved} /> Save
          </button>
          <button type="button" className="act act-remove" aria-label={"Remove " + card.title} onClick={() => actions.onDelete(card)}>Remove</button>
          <details className="more" onClick={(event) => {
            const menu = event.currentTarget;
            if (event.target instanceof Element && event.target.closest(".more-menu")) menu.open = false;
          }}>
            <summary>More</summary>
            <div className="more-menu">
              <button type="button" onClick={() => actions.onPass(card)}>Pass</button>
              {side === "sell" && <button type="button" onClick={() => actions.onHand(card)}>Hand off</button>}
              {shareLink ? <a href={shareLink} target="_blank" rel="noopener noreferrer">Share</a> : <button type="button" onClick={() => actions.onShare(card)}>Share</button>}
              <button type="button" onClick={() => actions.onDetails(card)}>Inspect</button>
            </div>
          </details>
        </div>
        <p className="caption"><strong>{card.title}</strong>{specs.length > 0 && <span className="specs"> · {specs.join(" · ")}</span>} {card.summary}</p>
        {pills.length > 0 && (
          <ul className="pills">{pills.map((pill) => <li key={pill}>{pill}</li>)}</ul>
        )}
        <p className="source-detail">{card.sourceDetail}</p>
        {card.comms[0] && <p className={"screen screen-" + card.comms[0].screen}><strong>{card.comms[0].screen}</strong> — {card.comms[0].reason}</p>}
        {sourceLink && <p className="source"><a href={sourceLink} target="_blank" rel="noopener noreferrer">Link you saved</a></p>}
        {when && <p className="when">{when}</p>}
      </div>
    </article>
  );
}
