import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8080,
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
        // Agrupa em chunks de vendor estáveis os pacotes que JÁ fazem parte da
        // carga inicial (providers eager), reduzindo cache invalidation entre
        // releases. NÃO agrupamos Recharts de propósito: ele só é importado por
        // páginas lazy, então o code-splitting automático do Rollup o mantém num
        // chunk assíncrono próprio, fora do first paint. (Agrupá-lo manualmente
        // faria o Rollup promovê-lo a import estático da entry.)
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
