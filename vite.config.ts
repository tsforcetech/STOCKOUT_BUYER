/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const proxyTarget = env.VITE_DEV_PROXY_TARGET || "https://stockout.flowb.io";

  return {
    // GitHub Pages serves project sites under /<repo>/; VITE_BASE_PATH sets that prefix at build time.
    base: env.VITE_BASE_PATH || "/",
    plugins: [
      react(),
      tailwindcss(),
      {
        // "off": every page noindex. "site"/"on": the shell is indexable and each page sets its own robots tag (src/lib/seo/site.ts).
        name: "seo-indexing-switch",
        transformIndexHtml: (html: string) =>
          ["on", "site"].includes((env.VITE_SEO_INDEXING ?? "").toLowerCase()) ? html : html.replace("</title>", '</title>\n    <meta name="robots" content="noindex, follow" />'),
      },
    ],
    resolve: {
      alias: { "@": path.resolve(__dirname, "src") },
    },
    server: {
      port: 5173,
      // In development the browser calls same-origin /api/*; Vite forwards it to the gateway.
      proxy: {
        "/api": { target: proxyTarget, changeOrigin: true, secure: true },
      },
    },
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ["react", "react-dom", "react-router"],
            query: ["@tanstack/react-query", "@tanstack/react-table"],
            forms: ["react-hook-form", "zod", "@hookform/resolvers"],
            ui: ["radix-ui", "sonner", "class-variance-authority", "tailwind-merge", "clsx"],
            icons: ["@phosphor-icons/react"],
          },
        },
      },
    },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: ["./src/test/setup.ts"],
      include: ["src/**/*.test.{ts,tsx}"],
      css: false,
      testTimeout: 20_000,
      // Match the live deploy: AED 10 fixed delivery shown before checkout (VITE_FREIGHT_FIXED_AED in the workflows).
      env: { VITE_FREIGHT_FIXED_AED: "10" },
    },
  };
});
