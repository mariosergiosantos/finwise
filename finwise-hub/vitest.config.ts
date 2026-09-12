import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    include: ["src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      // Piso de cobertura, nao meta: reflete o patamar real de hoje e existe
      // para bloquear regressao. A meta continua sendo 90% — ao subir a
      // cobertura, suba estes numeros junto (ratchet, nunca desca).
      thresholds: {
        statements: 74,
        lines: 76,
      },
      exclude: [
        "src/components/ui/**",
        "src/test/**",
        "src/main.tsx",
        "src/vite-env.d.ts",
        "src/lib/mock-data.ts",
      ],
    },
  },
});
