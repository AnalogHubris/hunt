import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Dialog } from "../components/Dialog.js";
import { FeedbackForm } from "../components/FeedbackForm.js";
import { Mark } from "../components/Mark.js";
import { ThemeToggle } from "../components/ThemeToggle.js";
import { go } from "../router.js";

export function Landing() {
  const [signedIn, setSignedIn] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const [thanks, setThanks] = useState("");
  useEffect(() => {
    api.me().then(() => setSignedIn(true), () => setSignedIn(false));
  }, []);
  return (
    <div className="landing">
      <a className="skip" href="#content">Skip to content</a>
      <header className="topbar">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); go("/"); }}>
          <Mark /><span className="brand-name">DealDesk</span>
        </a>
        <nav aria-label="Site">
          <ThemeToggle />
          <button type="button" className="btn" onClick={() => setFeedback(true)}>Feedback</button>
          <a href="/format">listing.json</a>
          <a href="/privacy">Privacy</a>
          {signedIn ? <button type="button" className="btn btn-signal" onClick={() => go("/app")}>Open your desk</button> : <button type="button" className="btn btn-ghost" onClick={() => go("/signin")}>Sign in</button>}
        </nav>
      </header>
      <main id="content">
        <p className="kicker">A buy and sell classifieds desk</p>
        <h1>Keep the hunt. Skip the noise.</h1>
        <p className="lede">DealDesk is a deal-hunting desk. Tell it what you want to buy, or write what you are selling. Paste candidates you already found. DealDesk checks the VIN, flags scam patterns, and keeps your bottom line off the public page.</p>
        <div className="cta">
          <button type="button" className="btn btn-signal" onClick={() => go(signedIn ? "/app" : "/signup")}>{signedIn ? "Open your desk" : "Create your desk"}</button>
          {!signedIn && <button type="button" className="btn" onClick={() => go("/signin")}>Sign in</button>}
        </div>
        <div className="split">
          <section className="panel">
            <p className="kicker">01 · Buying</p>
            <h2>A hunt with a private ceiling</h2>
            <ul>
              <li>Swipe through every photo. Save or remove with a button.</li>
              <li>The most you will pay stays on your desk.</li>
              <li>VIN check digit, a live NHTSA recall lookup, and a value sketch with a link out to KBB.</li>
            </ul>
          </section>
          <section className="panel">
            <p className="kicker">02 · Selling</p>
            <h2>A listing you can hand to anyone</h2>
            <ul>
              <li>A public page and a <a href="/format">listing.json</a> file.</li>
              <li>Your floor is never in the file or on the page.</li>
              <li>A Utah close checklist and a printable bill of sale. Other states can be added.</li>
            </ul>
          </section>
        </div>
        <ol className="steps">
          <li><strong>1. Make an account</strong><span>Email, password, and a recovery code shown once.</span></li>
          <li><strong>2. Start a hunt or a listing</strong><span>Or load a fictional sample if you want to look around first.</span></li>
          <li><strong>3. Decide with buttons</strong><span>DealDesk does not message anyone, agree to a price, or post to other sites.</span></li>
        </ol>
        <aside className="example" aria-label="Example of a candidate card">
          <p className="stamp">Example card · fictional</p>
          <h3>2018 Honda Civic EX</h3>
          <p className="price">$11,400</p>
          <p className="source"><span className="source-label">Source</span> Sample (fictional)</p>
          <p className="source-detail">Not a real listing. DealDesk does not fetch ads from other sites.</p>
        </aside>
      </main>
      {feedback && (
        <Dialog title="Feedback" onClose={() => setFeedback(false)}>
          <FeedbackForm onDone={() => { setFeedback(false); setThanks("Thanks. Your note is saved."); }} />
        </Dialog>
      )}
      {thanks && <div className="toast" role="status">{thanks}</div>}
      <footer className="site-footer">
        <p>DealDesk does not scrape Facebook, Craigslist, KSL, or OfferUp. The value sketch is not Kelley Blue Book. There are no reviews and no user counts on this page.</p>
        <p><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/format">Open listing format</a></p>
      </footer>
    </div>
  );
}
