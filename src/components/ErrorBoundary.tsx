import { Component, type ReactNode } from "react";

interface Props { children: ReactNode }
interface State { failed: boolean }

/** Catches a render crash so the desk shows a recovery screen instead of a blank page. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="boot-note">
        <h1>DealDesk hit a snag</h1>
        <p>Your account is still there. Reload to get back to the desk.</p>
        <button type="button" className="btn btn-signal" onClick={() => window.location.reload()}>Reload DealDesk</button>
      </main>
    );
  }
}
