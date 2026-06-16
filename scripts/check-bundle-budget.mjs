#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Budget de bundle — carga inicial (gzip)
//
// Mede o conjunto de JS/CSS que o navegador baixa no primeiro paint e falha o
// build (exit 1) se ultrapassar o teto. "Carga inicial" = o chunk de entry mais
// os chunks importados estaticamente (e seus CSS). Chunks dinâmicos (páginas
// lazy, Recharts) ficam de fora — é justamente o que NÃO entra no first paint.
//
// Zero dependências: usa apenas node:fs / node:path / node:zlib.
// Lê o manifest gerado pelo Vite (build.manifest = true) em dist/.vite/manifest.json.
//
// Teto ajustável via env BUNDLE_BUDGET_KB (KB gzip); senão usa BUDGET_KB abaixo.
// ─────────────────────────────────────────────────────────────────────────────
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const MANIFEST = join(DIST, ".vite", "manifest.json");

// Teto da carga inicial em KB gzip. Medido em 2026-06-02 pós-split: ~146 KB
// (era ~315 KB no bundle monolítico). Teto fixado ~12% acima para pegar
// regressões (ex.: importar Recharts de forma eager) sem ser frágil.
const BUDGET_KB = Number(process.env.BUNDLE_BUDGET_KB ?? 165);
const BUDGET_BYTES = BUDGET_KB * 1024;

if (!existsSync(MANIFEST)) {
  console.error(
    `✗ Manifest não encontrado em ${MANIFEST}.\n` +
      `  Rode "npm run build" antes (precisa de build.manifest = true no vite.config.ts).`,
  );
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));

// Entradas do manifest com isEntry: true representam os pontos de entrada do app.
const entryKeys = Object.keys(manifest).filter((k) => manifest[k].isEntry);
if (entryKeys.length === 0) {
  console.error("✗ Nenhuma entry (isEntry: true) encontrada no manifest.");
  process.exit(1);
}

// Percorre apenas imports estáticos (campo `imports`); ignora `dynamicImports`.
const initialFiles = new Set();
const seen = new Set();
const visit = (key) => {
  if (seen.has(key)) return;
  seen.add(key);
  const chunk = manifest[key];
  if (!chunk) return;
  if (chunk.file) initialFiles.add(chunk.file);
  for (const css of chunk.css ?? []) initialFiles.add(css);
  for (const imp of chunk.imports ?? []) visit(imp);
};
entryKeys.forEach(visit);

const rows = [...initialFiles]
  .map((file) => {
    const full = join(DIST, file);
    const gzip = existsSync(full) ? gzipSync(readFileSync(full)).length : 0;
    return { file, gzip };
  })
  .sort((a, b) => b.gzip - a.gzip);

const total = rows.reduce((sum, r) => sum + r.gzip, 0);
const kb = (n) => (n / 1024).toFixed(1).padStart(7);

console.log("Carga inicial (gzip):");
for (const r of rows) console.log(`  ${kb(r.gzip)} KB  ${r.file}`);
console.log(`  ${"-".repeat(9)}`);
console.log(`  ${kb(total)} KB  TOTAL  (teto: ${BUDGET_KB} KB)`);

if (total > BUDGET_BYTES) {
  console.error(
    `\n✗ Bundle acima do teto: ${(total / 1024).toFixed(1)} KB > ${BUDGET_KB} KB gzip.\n` +
      `  Reduza a carga inicial (lazy-load, vendor chunks) ou ajuste BUNDLE_BUDGET_KB de forma deliberada.`,
  );
  process.exit(1);
}

console.log(`\n✓ Dentro do budget (${(total / 1024).toFixed(1)} KB ≤ ${BUDGET_KB} KB gzip).`);
