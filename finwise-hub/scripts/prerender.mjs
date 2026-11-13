#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Pré-renderização das páginas públicas (SEO)
//
// Roda depois dos dois builds do Vite (cliente em dist/, SSR em dist-ssr/) e grava:
//   dist/index.html, dist/funcionalidades.html, dist/funcionalidades/<slug>.html,
//   dist/privacidade.html ...   snapshot HTML de cada página pública
//   dist/app-shell.html         shell vazio com noindex (rotas logadas e de auth)
//   dist/404.html               snapshot do 404 com noindex
//   dist/sitemap.xml
//
// As URLs absolutas saem com o marcador __SITE_URL__, que o nginx do container troca
// pela URL pública do ambiente (a imagem é a mesma em staging e produção).
//
// Zero dependências: usa apenas node:fs / node:path / node:url.
// ─────────────────────────────────────────────────────────────────────────────
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const SSR_DIR = join(ROOT, "dist-ssr");
const MANIFEST = join(DIST, ".vite", "manifest.json");
const SEO_BLOCK = /<!-- seo:start[\s\S]*?<!-- seo:end -->/;
const EMPTY_ROOT = '<div id="root"></div>';

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

for (const required of [join(DIST, "index.html"), MANIFEST, join(SSR_DIR, "entry.js")]) {
  if (!existsSync(required)) fail(`${required} não encontrado. Rode "npm run build".`);
}

const template = readFileSync(join(DIST, "index.html"), "utf8");
if (!SEO_BLOCK.test(template)) fail("index.html sem o bloco <!-- seo:start --> ... <!-- seo:end -->.");
if (!template.includes(EMPTY_ROOT)) fail(`index.html sem ${EMPTY_ROOT}.`);

const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));

/** Chunks JS de uma página (o próprio + imports estáticos), para <link rel="modulepreload">. */
function modulePreloads(sourceFile) {
  const files = new Set();
  const seen = new Set();
  const visit = (key) => {
    if (seen.has(key) || !manifest[key]) return;
    seen.add(key);
    const chunk = manifest[key];
    if (!chunk.isEntry) files.add(chunk.file);
    for (const dep of chunk.imports ?? []) visit(dep);
  };
  visit(sourceFile);
  if (seen.size === 0) fail(`${sourceFile} não está no manifest do Vite.`);
  return [...files].map((file) => `<link rel="modulepreload" crossorigin href="/${file}" />`).join("\n    ");
}

function sourceFor(path) {
  if (path === "/") return "src/pages/LandingPage.tsx";
  if (path === "/funcionalidades") return "src/pages/features/FeaturesIndex.tsx";
  if (path.startsWith("/funcionalidades/")) return "src/pages/features/FeaturePage.tsx";
  const legal = { "/privacidade": "PrivacyPolicy", "/termos": "TermsOfService", "/cookies": "CookiePolicy" }[path];
  if (legal) return `src/pages/legal/${legal}.tsx`;
  fail(`Página pública sem chunk mapeado em scripts/prerender.mjs: ${path}`);
}

function page({ head, body, preloads = "", snapshot }) {
  const root = body
    ? `<div id="root" data-prerendered>${snapshot ? `<div data-snapshot="${snapshot}">${body}</div>` : body}</div>`
    : EMPTY_ROOT;
  return template
    .replace(SEO_BLOCK, [head, preloads].filter(Boolean).join("\n    "))
    .replace(EMPTY_ROOT, root);
}

function outputFile(path) {
  return path === "/" ? join(DIST, "index.html") : join(DIST, `${path.slice(1)}.html`);
}

function write(file, content) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

const entry = await import(pathToFileURL(join(SSR_DIR, "entry.js")).href);

const pages = entry.renderPublicPages();
for (const { path, head, body } of pages) {
  write(
    outputFile(path),
    page({ head, body, preloads: modulePreloads(sourceFor(path)), snapshot: path === "/" ? "home" : undefined }),
  );
}

const notFound = entry.renderNotFound();
write(join(DIST, "404.html"), page({ ...notFound, preloads: modulePreloads("src/pages/NotFound.tsx") }));
write(join(DIST, "app-shell.html"), page({ head: entry.renderAppShellHead(), body: "" }));
write(join(DIST, "sitemap.xml"), entry.renderSitemap());

rmSync(SSR_DIR, { recursive: true, force: true });

console.log(`✓ Pré-renderizadas ${pages.length} páginas públicas, 404.html, app-shell.html e sitemap.xml.`);
