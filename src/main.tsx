import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/globals.css";
import { App } from "@/app/app";
import { reloadOnce } from "@/lib/utils/reload";
import { loadTaxSettings } from "@/lib/tax";

// Vite fires this when a lazily loaded page file can't be fetched (stale page after a deploy, dropped connection).
window.addEventListener("vite:preloadError", (event) => {
  if (reloadOnce()) event.preventDefault();
});

const root = createRoot(document.getElementById("root")!);
const render = (key?: string) =>
  root.render(
    <StrictMode>
      <App key={key} />
    </StrictMode>,
  );
render();
// FE18-07: VAT on/off comes from the server. Only if it differs from the remembered value is the app drawn again.
void loadTaxSettings().then((changed) => changed && render("tax"));
