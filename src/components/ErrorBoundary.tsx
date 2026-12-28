import { Component, type ReactNode } from "react";

/** Shows a way out instead of a blank page if something breaks. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 bg-bg p-8 text-center text-fg">
        <p className="font-serif text-2xl italic">Something went wrong</p>
        <p className="text-sm text-muted">Your messages are safe. Reloading usually fixes it.</p>
        <button type="button" onClick={() => window.location.reload()} className="bg-accent-gradient rounded-full px-6 py-3 font-semibold text-on-accent">Reload</button>
      </div>
    );
  }
}
