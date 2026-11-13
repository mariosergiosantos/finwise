#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Verificação de SEO do build
//
// Roda depois de "npm run build" e falha (exit 1) se alguma página pública
// pré-renderizada em dist/ quebrar o básico que os buscadores leem no HTML:
//   - exatamente um <h1>, com conteúdo pré-renderizado no #root;
//   - <title> único, até 60 caracteres;
//   - meta description única, entre 120 e 160 caracteres;
//   - canonical, og:url e og:image com o marcador __SITE_URL__;
//   - JSON-LD válido;
//   - sem noindex nas públicas, e com noindex em 404.html e app-shell.html;
//   - sitemap.xml com exatamente as páginas pré-renderizadas.
//
// Zero dependências: usa apenas node:fs / node:path / node:url.
// ─────────────────────────────────────────────────────────────────────────────
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const PLACEHOLDER = "__SITE_URL__";
const NOINDEX_FILES = ["404.html", "app-shell.html"];

const errors = [];
const error = (file, message) => errors.push(`${file}: ${message}`);

if (!existsSync(join(DIST, "sitemap.xml"))) {
  console.error('✗ dist/sitemap.xml não encontrado. Rode "npm run build" antes.');
  process.exit(1);
}

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === "assets" || name.startsWith(".") ? [] : htmlFiles(full);
    return name.endsWith(".html") ? [full] : [];
  });
}

const decode = (text) =>
  text.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attr = (html, pattern) => {
  const match = html.match(pattern);
  return match ? decode(match[1]) : null;
};

function pathFor(file) {
  const rel = relative(DIST, file).replace(/\\/g, "/").replace(/\.html$/, "");
  return rel === "index" ? "/" : `/${rel}`;
}

const titles = new Map();
const descriptions = new Map();
const publicPaths = [];

for (const file of htmlFiles(DIST)) {
  const rel = relative(DIST, file).replace(/\\/g, "/");
  const html = readFileSync(file, "utf8");
  const robots = attr(html, /<meta name="robots" content="([^"]*)"/);

  if (NOINDEX_FILES.includes(rel)) {
    if (!robots?.includes("noindex")) error(rel, "precisa de <meta name=\"robots\" content=\"noindex\">");
    if (html.includes('rel="canonical"')) error(rel, "não deve ter canonical");
    continue;
  }

  publicPaths.push(pathFor(file));
  if (robots?.includes("noindex")) error(rel, "página pública com noindex");

  const h1Count = (html.match(/<h1[\s>]/g) ?? []).length;
  if (h1Count !== 1) error(rel, `esperado 1 <h1>, encontrado ${h1Count}`);
  if (!html.includes('<div id="root" data-prerendered>')) error(rel, "sem conteúdo pré-renderizado no #root");

  const title = attr(html, /<title>([^<]*)<\/title>/);
  if (!title) error(rel, "sem <title>");
  else {
    if (title.length > 60) error(rel, `<title> com ${title.length} caracteres (máx. 60): "${title}"`);
    if (titles.has(title)) error(rel, `<title> repetido em ${titles.get(title)}`);
    titles.set(title, rel);
  }

  const description = attr(html, /<meta name="description" content="([^"]*)"/);
  if (!description) error(rel, "sem meta description");
  else {
    if (description.length < 120 || description.length > 160)
      error(rel, `description com ${description.length} caracteres (esperado 120–160)`);
    if (descriptions.has(description)) error(rel, `description repetida em ${descriptions.get(description)}`);
    descriptions.set(description, rel);
  }

  const expectedUrl = `${PLACEHOLDER}${pathFor(file)}`;
  const canonical = attr(html, /<link rel="canonical" href="([^"]*)"/);
  if (canonical !== expectedUrl) error(rel, `canonical "${canonical}" diferente de "${expectedUrl}"`);
  if (attr(html, /<meta property="og:url" content="([^"]*)"/) !== expectedUrl) error(rel, "og:url diferente do canonical");
  if (!attr(html, /<meta property="og:image" content="([^"]*)"/)?.startsWith(PLACEHOLDER))
    error(rel, "og:image ausente ou sem URL absoluta");

  const jsonLd = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
  if (jsonLd.length === 0) error(rel, "sem JSON-LD");
  for (const [, json] of jsonLd) {
    try {
      const data = JSON.parse(json);
      if (data["@context"] !== "https://schema.org") error(rel, "JSON-LD sem @context schema.org");
    } catch (cause) {
      error(rel, `JSON-LD inválido (${cause.message})`);
    }
  }
}

const sitemap = readFileSync(join(DIST, "sitemap.xml"), "utf8");
const sitemapPaths = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, loc]) => {
  const path = loc.replace(PLACEHOLDER, "");
  return path === "/" ? "/" : path.replace(/\/$/, "");
});
const missing = publicPaths.filter((path) => !sitemapPaths.includes(path));
const extra = sitemapPaths.filter((path) => !publicPaths.includes(path));
if (missing.length) error("sitemap.xml", `faltam: ${missing.join(", ")}`);
if (extra.length) error("sitemap.xml", `sem página pré-renderizada: ${extra.join(", ")}`);

const robotsTxt = readFileSync(join(DIST, "robots.txt"), "utf8");
if (!robotsTxt.includes(`Sitemap: ${PLACEHOLDER}/sitemap.xml`)) error("robots.txt", "sem a linha Sitemap");

if (errors.length) {
  console.error(`✗ SEO: ${errors.length} problema(s)\n  ${errors.join("\n  ")}`);
  process.exit(1);
}
console.log(`✓ SEO: ${publicPaths.length} páginas públicas, títulos e descriptions únicos, sitemap em dia.`);
