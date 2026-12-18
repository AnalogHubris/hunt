import { useEffect, useState } from "react";
import { api } from "../api.js";
import { EBAY_SELL_URL, buildEbayDraft, ebayDraftText, type EbayDraft, type EbayFulfillment } from "../../shared/ebay.js";
import type { Listing } from "../../shared/types.js";

export function EbaySheet({ listing }: { listing: Listing }) {
  const seed = buildEbayDraft(listing);
  const [draft, setDraft] = useState<EbayDraft>(seed);
  const [status, setStatus] = useState("Checking eBay…");
  const [note, setNote] = useState("");
  useEffect(() => {
    let live = true;
    void api.ebayStatus().then((result) => {
      if (!live) return;
      setStatus(result.status);
    }).catch(() => {
      if (live) setStatus("Ready for eBay");
    });
    return () => { live = false; };
  }, []);

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNote("Copied " + label);
    } catch {
      setNote("Could not copy");
    }
  }

  return (
    <div className="ebay">
      <p className="banner">{status}</p>
      <p>DealDesk drafts this for you. It does not post to eBay. Open eBay and paste the fields yourself.</p>
      <label className="field">
        <span>Title · {draft.title.length} / 80</span>
        <input maxLength={80} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value.slice(0, 80) })} />
      </label>
      <label className="field"><span>Buy It Now</span><input inputMode="numeric" value={draft.price} onChange={(event) => setDraft({ ...draft, price: Number(event.target.value) || 0 })} /></label>
      <label className="check-line"><input type="checkbox" checked={draft.bestOffer} onChange={(event) => setDraft({ ...draft, bestOffer: event.target.checked })} /> Best Offer</label>
      <label className="field">
        <span>Delivery</span>
        <select value={draft.fulfillment} onChange={(event) => setDraft({ ...draft, fulfillment: event.target.value as EbayFulfillment })}>
          <option>Local pickup</option>
          <option>Shipping</option>
        </select>
      </label>
      <label className="field">
        <span>Condition</span>
        <select value={draft.condition} onChange={(event) => setDraft({ ...draft, condition: event.target.value as EbayDraft["condition"] })}>
          <option>New</option>
          <option>Open box</option>
          <option>Used</option>
          <option>For parts</option>
        </select>
      </label>
      <label className="field"><span>Description</span><textarea rows={6} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
      <ul>{draft.specifics.map((item) => <li key={item.name}>{item.name}: {item.value}</li>)}</ul>
      <div className="share">
        <button type="button" className="btn btn-signal" onClick={() => void copy(ebayDraftText(draft), "the draft")}>Copy all</button>
        <button type="button" className="btn" onClick={() => void copy(draft.title, "the title")}>Copy title</button>
        <button type="button" className="btn" onClick={() => void copy(String(draft.price), "the price")}>Copy price</button>
        <button type="button" className="btn" onClick={() => void copy(draft.description, "the description")}>Copy description</button>
        <a className="btn" href={EBAY_SELL_URL} target="_blank" rel="noopener noreferrer">Open eBay</a>
      </div>
      {note && <p className="meta">{note}</p>}
    </div>
  );
}
