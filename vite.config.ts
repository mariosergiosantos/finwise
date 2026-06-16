import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8081,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
  build: {
    // Gera dist/.vite/manifest.json, consumido por scripts/check-bundle-budget.mjs.
    manifest: true,
    rollupOptions: {
      output: {
        // Agrupa em chunks de vendor estáveis os pacotes da carga inicial,
        // reduzindo cache invalidation entre releases. (admin-hub não usa Recharts.)
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("@radix-ui")) return "radix";
          if (id.includes("@tanstack")) return "query";
          if (/[\\/]react(-dom|-router-dom)?[\\/]|[\\/]scheduler[\\/]/.test(id)) return "react-vendor";
        },
      },
    },
  },
}));
