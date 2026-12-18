import { useState, type FormEvent } from "react";
import { ApiError, api } from "../api.js";
import { Dialog } from "../components/Dialog.js";
import { FeedbackForm } from "../components/FeedbackForm.js";
import { Mark } from "../components/Mark.js";
import { ThemeToggle } from "../components/ThemeToggle.js";
import { go } from "../router.js";

export function Auth({ mode }: { mode: "in" | "up" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [recover, setRecover] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const [thanks, setThanks] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      if (recover) await api.recover({ email, code, password });
      else if (mode === "up") {
        const result = await api.signup({ email, password, displayName: name });
        setRecoveryCode(result.recoveryCode);
        setBusy(false);
        return;
      } else await api.login({ email, password });
      go("/app");
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Something went wrong");
    } finally { setBusy(false); }
  }

  if (recoveryCode) {
    return (
      <div className="auth">
        <main className="panel narrow" id="content">
          <h1>Save this recovery code</h1>
          <p>It is the only way to reset your password. DealDesk does not email it, and it will not be shown again.</p>
          <p className="recovery" aria-label="Recovery code">{recoveryCode}</p>
          <button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(recoveryCode)}>Copy code</button>
          <button type="button" className="btn btn-signal" onClick={() => go("/app")}>I saved it</button>
        </main>
      </div>
    );
  }

  return (
    <div className="auth">
      <a className="skip" href="#content">Skip to content</a>
      <header className="topbar">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); go("/"); }}><Mark /><span className="brand-name">DealDesk</span></a>
        <div className="top-actions">
          <ThemeToggle />
          <button type="button" className="btn" onClick={() => setFeedback(true)}>Feedback</button>
        </div>
      </header>
      {feedback && (
        <Dialog title="Feedback" onClose={() => setFeedback(false)}>
          <FeedbackForm contactDefault={email} onDone={() => { setFeedback(false); setThanks("Thanks. Your note is saved."); }} />
        </Dialog>
      )}
      {thanks && <div className="toast" role="status">{thanks}</div>}
      <main className="panel narrow" id="content">
        <h1>{recover ? "Reset your password" : mode === "up" ? "Create your desk" : "Sign in"}</h1>
        <form onSubmit={(event) => void submit(event)}>
          {mode === "up" && !recover && (
            <label className="field"><span>Name</span><input value={name} onChange={(event) => setName(event.target.value)} autoComplete="nickname" required maxLength={40} /></label>
          )}
          <label className="field"><span>Email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required /></label>
          {recover && <label className="field"><span>Recovery code</span><input value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" required /></label>}
          <label className="field">
            <span>{recover ? "New password" : "Password"}</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "up" || recover ? "new-password" : "current-password"} required minLength={10} />
            <small>At least 10 characters.</small>
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-signal" disabled={busy}>{busy ? "Working…" : recover ? "Set password" : mode === "up" ? "Create account" : "Sign in"}</button>
        </form>
        <p className="meta">
          {mode === "up" && !recover && <>Already have a desk? <button type="button" className="link" onClick={() => go("/signin")}>Sign in</button></>}
          {mode === "in" && !recover && <>New here? <button type="button" className="link" onClick={() => go("/signup")}>Create an account</button></>}
          {mode === "in" && <button type="button" className="link" onClick={() => setRecover((value) => !value)}>{recover ? "Back to sign in" : "I have a recovery code"}</button>}
        </p>
      </main>
    </div>
  );
}
