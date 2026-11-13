import { afterEach, describe, expect, it, vi } from "vitest";
import * as pages from "@/lazy-pages";

describe("preloadPublicRoute", () => {
  afterEach(() => vi.restoreAllMocks());

  const spyOn = (name: "LandingPage" | "FeaturesIndex" | "FeaturePage" | "TermsOfService" | "NotFound") =>
    vi.spyOn(pages[name], "preload").mockResolvedValue(undefined);

  it.each([
    ["/", "LandingPage"],
    ["/funcionalidades", "FeaturesIndex"],
    ["/funcionalidades/", "FeaturesIndex"],
    ["/funcionalidades/controle-de-gastos", "FeaturePage"],
    ["/funcionalidades/qualquer-coisa", "FeaturePage"],
    ["/termos", "TermsOfService"],
    ["/nao-existe", "NotFound"],
  ] as const)("%s pré-carrega %s", async (path, name) => {
    const spy = spyOn(name);
    await pages.preloadPublicRoute(path);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("carrega de verdade o chunk da página", async () => {
    await expect(pages.preloadPublicRoute("/cookies")).resolves.toBeDefined();
  });
});
