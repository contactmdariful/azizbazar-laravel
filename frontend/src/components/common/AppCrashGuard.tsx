import { Component, type ReactNode } from "react";
import { clearShopCache } from "@/lib/shopCache";

const FLAG = "aziz_crash_reloaded";

/** On the first startup crash: clear saved shop data and reload once. Afterwards show a Reload message. */
export function recoverFromCrash(): boolean {
  try {
    if (sessionStorage.getItem(FLAG)) return false;
    sessionStorage.setItem(FLAG, "1");
  } catch { return false; }
  clearShopCache();
  window.location.reload();
  return true;
}

export class AppCrashGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { recoverFromCrash(); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center bg-background text-foreground">
        <p className="text-lg font-semibold">Something went wrong while loading.</p>
        <button
          className="rounded-md bg-primary px-5 py-2 text-primary-foreground"
          onClick={() => { clearShopCache(); try { sessionStorage.removeItem(FLAG); } catch { /* ignore */ } window.location.reload(); }}
        >
          Reload
        </button>
      </div>
    );
  }
}
