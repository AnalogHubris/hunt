import { useState, type FormEvent } from "react";
import { ApiError, api } from "../api.js";

const KINDS = [
  { id: "feature", label: "Feature request" },
  { id: "bug", label: "Bug / issue" },
  { id: "general", label: "General feedback" },
] as const;

export function FeedbackForm({ contactDefault, onDone }: { contactDefault?: string; onDone: () => void }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("feature");
  const [note, setNote] = useState("");
  const [contact, setContact] = useState(contactDefault ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.sendFeedback({ kind, note, contact: contact.trim() || undefined });
      onDone();
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "Could not send that");
      setBusy(false);
    }
  }

  return (
    <form className="feedback-form" onSubmit={(event) => void submit(event)}>
      <fieldset className="kind-picks">
        <legend>What is this?</legend>
        {KINDS.map((item) => (
          <label key={item.id} className={kind === item.id ? "on" : ""}>
            <input type="radio" name="kind" value={item.id} checked={kind === item.id} onChange={() => setKind(item.id)} />
            {item.label}
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span>Note · {note.length} / 2,000</span>
        <textarea required rows={4} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="A short note is enough" />
      </label>
      <label className="field">
        <span>Email or contact, optional</span>
        <input value={contact} maxLength={120} onChange={(event) => setContact(event.target.value)} autoComplete="email" />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn btn-signal" type="submit" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
    </form>
  );
}
