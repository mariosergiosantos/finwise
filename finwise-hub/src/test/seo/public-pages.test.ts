import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FEATURE_PAGES, getFeaturePage } from "@/content/feature-pages";
import { APP_ROUTE_PATHS, findPublicPage, normalizePath, PUBLIC_PAGES } from "@/seo/public-pages";

const ROOT = join(__dirname, "..", "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("registro de páginas públicas", () => {
  it("títulos de até 60 caracteres e descriptions entre 120 e 160, todos únicos", () => {
    for (const page of PUBLIC_PAGES) {
      expect(page.title.length, page.path).toBeLessThanOrEqual(60);
      expect(page.description.length, page.path).toBeGreaterThanOrEqual(120);
      expect(page.description.length, page.path).toBeLessThanOrEqual(160);
    }
    expect(new Set(PUBLIC_PAGES.map((p) => p.title)).size).toBe(PUBLIC_PAGES.length);
    expect(new Set(PUBLIC_PAGES.map((p) => p.description)).size).toBe(PUBLIC_PAGES.length);
    expect(new Set(PUBLIC_PAGES.map((p) => p.path)).size).toBe(PUBLIC_PAGES.length);
  });

  it("datas de atualização em ISO", () => {
    for (const page of PUBLIC_PAGES) expect(page.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("encontra páginas com ou sem barra final", () => {
    expect(normalizePath("/termos/")).toBe("/termos");
    expect(normalizePath("/")).toBe("/");
    expect(findPublicPage("/termos/")?.path).toBe("/termos");
    expect(findPublicPage("/dashboard")).toBeUndefined();
  });

  it("nenhuma rota do app é pública", () => {
    for (const path of APP_ROUTE_PATHS) expect(findPublicPage(path)).toBeUndefined();
  });
});

describe("conteúdo das páginas de funcionalidade", () => {
  it("cada página tem seções, passos, FAQ e links relacionados válidos", () => {
    for (const page of FEATURE_PAGES) {
      expect(page.sections.length, page.slug).toBeGreaterThanOrEqual(3);
      expect(page.steps.length, page.slug).toBeGreaterThanOrEqual(3);
      expect(page.faq.length, page.slug).toBeGreaterThanOrEqual(3);
      expect(page.related.length, page.slug).toBeGreaterThan(0);
      for (const slug of page.related) {
        expect(getFeaturePage(slug), `${page.slug} -> ${slug}`).toBeDefined();
        expect(slug).not.toBe(page.slug);
      }
    }
  });

  it("não cita preços, que vêm da API de billing e podem mudar", () => {
    expect(JSON.stringify(FEATURE_PAGES)).not.toMatch(/R\$\s?\d/);
  });

  it("Open Finance: deixa claro o consentimento, a revogação e os limites por plano", () => {
    const page = getFeaturePage("open-finance")!;
    const text = JSON.stringify(page);
    expect(text).toMatch(/consentimento/i);
    expect(text).toMatch(/desconectar/i);
    expect(page.availability).toMatch(/Pro \(até 3 conexões\)/);
    expect(page.availability).toMatch(/Família \(até 8 conexões\)/);
    expect(text).not.toMatch(/regulad[oa]|certificad[oa]|homologad[oa]/i);
  });
});

describe("sincronia com App.tsx e nginx.conf", () => {
  const app = read("src/App.tsx");
  const routePaths = [...app.matchAll(/path="([^"]+)"/g)].map(([, path]) => path);

  it("App.tsx declara as rotas públicas e as do app", () => {
    for (const page of PUBLIC_PAGES.filter((p) => p.kind !== "feature")) expect(routePaths).toContain(page.path);
    expect(routePaths).toContain("/funcionalidades/:slug");
    for (const path of APP_ROUTE_PATHS) expect(routePaths).toContain(path);
  });

  it("toda rota do App.tsx é pública, do app, curinga ou redirect", () => {
    const known = new Set([...PUBLIC_PAGES.map((p) => p.path), ...APP_ROUTE_PATHS, "/funcionalidades/:slug", "*", "/landing"]);
    for (const path of routePaths) expect(known.has(path), path).toBe(true);
  });

  const nginx = read("nginx.conf");
  const mapBody = (name: string) => {
    const match = nginx.match(new RegExp(`map \\$uri \\$${name} \\{([\\s\\S]*?)\\n\\}`));
    if (!match) throw new Error(`map $${name} não encontrado em nginx.conf`);
    return match[1];
  };
  const mapMatches = (name: string, uri: string) =>
    mapBody(name)
      .split("\n")
      .map((line) => line.trim().replace(/;$/, ""))
      .filter((line) => line && !line.startsWith("#") && !line.startsWith("default"))
      .some((line) => {
        const [pattern, value] = line.split(/\s+/);
        if (value !== "1") return false;
        return pattern.startsWith("~") ? new RegExp(pattern.slice(1)).test(uri) : pattern === uri;
      });
  const servedFile = (path: string) => (path === "/" ? "/index.html" : `${path}.html`);

  it("$seo_public_route cobre o arquivo de cada página pública e nada do app", () => {
    for (const page of PUBLIC_PAGES) expect(mapMatches("seo_public_route", servedFile(page.path)), page.path).toBe(true);
    expect(mapMatches("seo_public_route", "/app-shell.html")).toBe(false);
    expect(mapMatches("seo_public_route", "/404.html")).toBe(false);
  });

  it("$app_route lista exatamente as rotas do app", () => {
    for (const path of APP_ROUTE_PATHS) expect(mapMatches("app_route", path), path).toBe(true);
    for (const page of PUBLIC_PAGES) expect(mapMatches("app_route", page.path), page.path).toBe(false);
    expect(mapMatches("app_route", "/dashboard/extra")).toBe(false);
    expect(mapMatches("app_route", "/nao-existe")).toBe(false);
  });
});
