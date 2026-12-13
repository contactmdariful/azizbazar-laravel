import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { AppCrashGuard, recoverFromCrash } from "./components/common/AppCrashGuard";
import "./index.css";

// A startup error outside React (e.g. while restoring saved data) also triggers one cache-clearing reload
window.addEventListener("error", (e) => {
  if (!(window as unknown as { __appMounted?: boolean }).__appMounted && !String(e.message).includes("ResizeObserver")) recoverFromCrash();
});

createRoot(document.getElementById("root")!).render(
  <AppCrashGuard>
    <App />
  </AppCrashGuard>,
);
(window as unknown as { __appMounted?: boolean }).__appMounted = true;
setTimeout(() => { try { sessionStorage.removeItem("aziz_crash_reloaded"); } catch { /* ignore */ } }, 15000);
