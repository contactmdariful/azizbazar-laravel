import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

// Landing pages (ad links to /product/..., /shop) live in their own chunks. Without help the
// browser only requests them after the main bundle has downloaded and run, showing a blank
// "loading" step. This injects a tiny head script that starts downloading the chunk for the
// current URL (plus its imports) in parallel with the main bundle.
const ROUTE_PRELOADS: Record<string, string> = {
  "/product/": "src/pages/ProductDetail.tsx",
  "/shop": "src/pages/Shop.tsx",
};

function routePreload(): Plugin {
  return {
    name: "route-preload",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
        const byFile = new Map(chunks.map((c) => [c.fileName, c]));
        const entry = chunks.find((c) => c.type === "chunk" && c.isEntry);
        const alreadyLoaded = new Set<string>();
        const walk = (file: string, out: Set<string>) => {
          if (out.has(file)) return;
          out.add(file);
          const c = byFile.get(file);
          if (c && c.type === "chunk") c.imports.forEach((i) => walk(i, out));
        };
        if (entry && entry.type === "chunk") walk(entry.fileName, alreadyLoaded);
        const map: Record<string, string[]> = {};
        for (const [prefix, source] of Object.entries(ROUTE_PRELOADS)) {
          const chunk = chunks.find((c) => c.type === "chunk" && c.facadeModuleId?.replace(/\\/g, "/").endsWith(source));
          if (!chunk) continue;
          const files = new Set<string>();
          walk(chunk.fileName, files);
          map[prefix] = [...files].filter((f) => !alreadyLoaded.has(f)).map((f) => `/${f}`);
        }
        const script = `<script>(function(){try{var m=${JSON.stringify(map)},p=location.pathname;for(var k in m){if(p.indexOf(k)===0){m[k].forEach(function(f){var l=document.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href=f;document.head.appendChild(l)})}}}catch(e){}})()</script>`;
        // Must run before any stylesheet link: inline scripts wait for preceding CSS to load.
        return html.replace(/<meta charset="UTF-8"\s*\/?>/i, (m) => `${m}\n    ${script}`);
      },
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  define: { __BUILD_ID__: JSON.stringify(String(Date.now())) },
  plugins: [
    react(),
    routePreload(),
    mode === "development" && componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    // Target modern browsers for smaller bundles
    target: "esnext",
    // Enable CSS code splitting
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        // Only group core vendors; heavy admin libs (recharts, html2canvas) stay
        // in lazy chunks so shared helpers like clsx never drag them onto the storefront.
        manualChunks: {
          "react-vendor": ["react", "react-dom"],
          "router": ["react-router-dom"],
          "query": ["@tanstack/react-query"],
          "supabase": ["@supabase/supabase-js"],
        },
      },
    },
  },
}));
