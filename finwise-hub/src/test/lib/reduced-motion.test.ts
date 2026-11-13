import { afterEach, describe, it, expect, vi } from "vitest";
import { prefersReducedMotion, scrollToSection } from "@/lib/utils";

const originalMatchMedia = window.matchMedia;

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => {
  window.matchMedia = originalMatchMedia;
  document.body.innerHTML = "";
});

describe("prefersReducedMotion", () => {
  it("segue a preferência do sistema", () => {
    mockReducedMotion(true);
    expect(prefersReducedMotion()).toBe(true);
    mockReducedMotion(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it("sem matchMedia (ambientes antigos) assume movimento normal", () => {
    // @ts-expect-error simulando navegador sem suporte
    window.matchMedia = undefined;
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe("scrollToSection", () => {
  it("rola sem animação quando o usuário pediu menos movimento", () => {
    mockReducedMotion(true);
    const section = document.createElement("section");
    section.id = "planos";
    section.scrollIntoView = vi.fn();
    document.body.appendChild(section);

    scrollToSection("planos");

    expect(section.scrollIntoView).toHaveBeenCalledWith({ behavior: "auto" });
  });

  it("rola com animação suave no caso padrão e ignora ids inexistentes", () => {
    mockReducedMotion(false);
    const section = document.createElement("section");
    section.id = "faq";
    section.scrollIntoView = vi.fn();
    document.body.appendChild(section);

    scrollToSection("faq");
    scrollToSection("nao-existe");

    expect(section.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth" });
  });
});
