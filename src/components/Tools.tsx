import { useEffect, useState } from "react";
import { api } from "../api.js";
import { usd } from "../../shared/format.js";
import { shareTargets } from "../../shared/share.js";
import { billOfSaleFor, checklistFor, listStates } from "../../shared/states/index.js";
import type { TrustReport } from "../../shared/trust.js";
import type { Deal, FeedCard, Listing, Vehicle } from "../../shared/types.js";
import { estimatePrivateParty, kbbLink, priceVerdict } from "../../shared/value.js";

type Tab = "trust" | "value" | "json" | "share" | "close";

export function Tools({ deal, card, onChanged }: { deal: Deal; card?: FeedCard; onChanged: () => Promise<void> }) {
  const listing = deal.side === "sell" ? deal : undefined;
  const vehicle = card?.vehicle ?? listing?.vehicle;
  const price = card?.price ?? listing?.ask;
  const tabs: Tab[] = listing && !card ? ["json", "share", "value", "trust", "close"] : ["trust", "value", "json", "close"];
  const [tab, setTab] = useState<Tab>(tabs[0]);
  const names: Record<Tab, string> = { trust: "VIN and flags", value: "Value", json: "listing.json", share: "Share", close: "Close the deal" };
  return (
    <div>
      <div className="tabs" role="tablist" aria-label="Listing tools">
        {tabs.map((id) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{names[id]}</button>)}
      </div>
      {tab === "trust" && <TrustTool vehicle={vehicle} price={price} text={card?.summary ?? listing?.description} />}
      {tab === "value" && <ValueTool vehicle={vehicle} price={price} />}
      {tab === "json" && <JsonTool path={card ? "/api/deals/" + deal.id + "/cards/" + card.id + "/listing.json" : "/api/deals/" + deal.id + "/listing.json"} />}
      {tab === "share" && listing && <ShareTool listing={listing} onChanged={onChanged} />}
      {tab === "close" && <CloseTool side={deal.side} vehicle={vehicle} price={price} dealId={deal.id} />}
    </div>
  );
}

function TrustTool({ vehicle, price, text }: { vehicle?: Vehicle; price?: number; text?: string }) {
  const [vin, setVin] = useState(vehicle?.vin ?? "");
  const [report, setReport] = useState<TrustReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(next = vin) {
    setBusy(true); setError("");
    try {
      const estimate = vehicle ? estimatePrivateParty({ ...vehicle, asOfYear: new Date().getFullYear() }) : undefined;
      const query: Record<string, string> = {};
      if (vehicle?.year) query.year = String(vehicle.year);
      if (vehicle?.titleStatus) query.titleStatus = vehicle.titleStatus;
      if (price !== undefined) query.price = String(price);
      if (estimate?.supported) query.estimateMid = String(estimate.mid);
      if (text) query.text = text.slice(0, 500);
      setReport(await api.trust(next, query));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Check failed"); }
    finally { setBusy(false); }
  }
  return (
    <div>
      <label className="field"><span>VIN</span><input value={vin} onChange={(event) => setVin(event.target.value)} autoComplete="off" spellCheck={false} /></label>
      <button type="button" className="btn btn-signal" disabled={busy || vin.trim().length < 11} onClick={() => void run()}>{busy ? "Checking…" : "Run check"}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {report && (
        <div>
          {report.demoBanner && <p className="banner">{report.demoBanner}</p>}
          <p className={"verdict verdict-" + report.verdict}>{report.verdict === "walk" ? "Walk away" : report.verdict === "caution" ? "Look closer" : "Nothing local is wrong"}</p>
          <p className="meta">{report.manufacturer ?? "Maker not in the small built-in table"}{report.decodedYears.length ? " · VIN year code " + report.decodedYears.join(" or ") : ""} · check digit {report.checkDigitOk ? "matches" : "does not match"}</p>
          {report.redFlags.length > 0 && <ul className="flags">{report.redFlags.map((flag) => <li key={flag}>{flag}</li>)}</ul>}
          <div className="providers">
            {report.providers.map((provider) => (
              <section key={provider.id} className={"provider status-" + provider.status}>
                <p><strong>{provider.name}</strong> <span className={"mode mode-" + provider.mode}>{provider.mode}</span></p>
                <ul>{provider.findings.map((finding) => <li key={finding}>{finding}</li>)}</ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ValueTool({ vehicle, price }: { vehicle?: Vehicle; price?: number }) {
  if (!vehicle) return <p>Add a year, make, and model to see the depreciation sketch. DealDesk will still not pretend it is a Kelley Blue Book value.</p>;
  const estimate = estimatePrivateParty({ ...vehicle, asOfYear: new Date().getFullYear() });
  const verdict = priceVerdict(price, estimate);
  if (!estimate.supported) return <p>{estimate.notes[0]}</p>;
  return (
    <div>
      <p className="meta">{estimate.method}</p>
      <div className="range"><span>{usd(estimate.low)}</span><strong>{usd(estimate.mid)}</strong><span>{usd(estimate.high)}</span></div>
      <p className={"verdict verdict-" + (verdict.tone === "suspicious" ? "walk" : "caution")}>{verdict.text}</p>
      {estimate.notes.map((note) => <p key={note} className="meta">{note}</p>)}
      <p><a href={kbbLink(vehicle)} target="_blank" rel="noopener noreferrer">Open Kelley Blue Book for this vehicle</a>. DealDesk does not read a price back from KBB.</p>
    </div>
  );
}

function JsonTool({ path }: { path: string }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let cancel = false;
    api.listingJson(path).then((data) => { if (!cancel) setText(JSON.stringify(data, null, 2)); }, (reason: Error) => { if (!cancel) setError(reason.message); });
    return () => { cancel = true; };
  }, [path]);
  return (
    <div>
      <p className="meta">This is the public shape. Floor, ceiling, and notes are not in it.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {text && <pre className="json">{text}</pre>}
      {text && <button type="button" className="btn" onClick={() => download("listing.json", text)}>Download listing.json</button>}
    </div>
  );
}

function ShareTool({ listing, onChanged }: { listing: Listing; onChanged: () => Promise<void> }) {
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const url = window.location.origin + "/l/" + listing.id;
  const targets = shareTargets(url, listing.title, usd(listing.ask));
  async function publish() {
    setError("");
    try { await api.patchDeal(listing.id, { published: true }); await onChanged(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not publish"); }
  }
  return (
    <div>
      {!listing.published && <p className="banner">The share page is off. Publishing shows the public fields to anyone with the link. Your floor stays on this desk.</p>}
      {!listing.published && <button type="button" className="btn btn-signal" onClick={() => void publish()}>Publish share page</button>}
      {listing.published && <p>Anyone with the link can view the public page.</p>}
      <div className="share">
        {targets.map((target) => target.id === "copy" ? (
          <button key={target.id} type="button" className="btn" onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy link"}</button>
        ) : (
          <a key={target.id} className="btn" href={target.href}>{target.label}</a>
        ))}
        {listing.published && <a className="btn" href={"/l/" + listing.id} target="_blank" rel="noopener noreferrer">Open public page</a>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function CloseTool({ side, vehicle, price, dealId }: { side: "buy" | "sell"; vehicle?: Vehicle; price?: number; dealId: string }) {
  const sections = checklistFor("UT", side, vehicle, new Date().getFullYear()) ?? [];
  const storageKey = "hunt-check-" + dealId;
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return parsed as Record<string, boolean>;
    } catch { return {}; }
  });
  const [bill, setBill] = useState({ sellerName: "", sellerAddress: "", buyerName: "", buyerAddress: "", tradeIn: "", allowance: "", date: new Date().toISOString().slice(0, 10) });
  function toggle(id: string) {
    const next = { ...checked, [id]: !checked[id] };
    setChecked(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* private mode */ }
  }
  const printable = vehicle && price ? billOfSaleFor("UT", {
    ...bill, vehicle, price, tradeInAllowance: bill.allowance ? Number(bill.allowance) || 0 : 0, date: bill.date,
  }) : "";
  return (
    <div>
      <p className="meta">Utah is the first close checklist. {listStates().map((state) => state.name).join(", ")} is available. Other states can be added as modules. This is general information, not legal advice.</p>
      {sections.map((section) => (
        <fieldset key={section.id} className="check">
          <legend>{section.title}</legend>
          {section.items.map((item) => (
            <label key={item.id} className={checked[item.id] ? "checked" : ""}>
              <input type="checkbox" checked={!!checked[item.id]} onChange={() => toggle(item.id)} />
              <span>{item.text}{item.why && <em>{item.why}</em>}{item.link && <> <a href={item.link} target="_blank" rel="noopener noreferrer">Source</a></>}</span>
            </label>
          ))}
        </fieldset>
      ))}
      {vehicle && price ? (
        <div className="print-sheet">
          <h3>Bill of sale worksheet</h3>
          <p className="meta">Lined up with Utah form TC-843. Print this, then sign the official PDF.</p>
          <div className="grid-2">
            <label className="field"><span>Seller name</span><input value={bill.sellerName} onChange={(event) => setBill({ ...bill, sellerName: event.target.value })} /></label>
            <label className="field"><span>Seller address</span><input value={bill.sellerAddress} onChange={(event) => setBill({ ...bill, sellerAddress: event.target.value })} /></label>
            <label className="field"><span>Buyer name</span><input value={bill.buyerName} onChange={(event) => setBill({ ...bill, buyerName: event.target.value })} /></label>
            <label className="field"><span>Buyer address</span><input value={bill.buyerAddress} onChange={(event) => setBill({ ...bill, buyerAddress: event.target.value })} /></label>
            <label className="field"><span>Date</span><input type="date" value={bill.date} onChange={(event) => setBill({ ...bill, date: event.target.value })} /></label>
            <label className="field"><span>Trade-in allowance</span><input inputMode="numeric" value={bill.allowance} onChange={(event) => setBill({ ...bill, allowance: event.target.value })} /></label>
          </div>
          <pre className="json bos">{printable}</pre>
          <button type="button" className="btn" onClick={() => window.print()}>Print worksheet</button>
        </div>
      ) : <p>Add vehicle details to print a bill-of-sale worksheet.</p>}
    </div>
  );
}

function download(name: string, text: string) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
