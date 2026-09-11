import { describe, it, expect } from "vitest";
import { cn, parseCurrencyInput } from "@/lib/utils";

describe("parseCurrencyInput", () => {
  it("interpreta o formato pt-BR com separador de milhar", () => {
    expect(parseCurrencyInput("1.250,50")).toBe(1250.5);
    expect(parseCurrencyInput("1.000.000,00")).toBe(1000000);
  });

  it("interpreta vírgula como separador decimal", () => {
    expect(parseCurrencyInput("99,90")).toBe(99.9);
  });

  it("trata ponto como decimal quando não há vírgula", () => {
    expect(parseCurrencyInput("1250.50")).toBe(1250.5);
    expect(parseCurrencyInput("42")).toBe(42);
  });

  it("devolve NaN para entrada vazia ou inválida", () => {
    expect(parseCurrencyInput("")).toBeNaN();
    expect(parseCurrencyInput("   ")).toBeNaN();
    expect(parseCurrencyInput("abc")).toBeNaN();
  });
});

describe("cn", () => {
  it("merges simple classnames", () => {
    expect(cn("foo", "bar")).toBe("foo bar");
  });

  it("handles conditional classnames via clsx", () => {
    // eslint-disable-next-line no-constant-binary-expression
    expect(cn("base", false && "hidden", "visible")).toBe("base visible");
    expect(cn("base", { active: true, disabled: false })).toBe("base active");
  });

  it("resolves Tailwind conflicts — last value wins", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500");
  });

  it("handles undefined and null gracefully", () => {
    expect(cn("foo", undefined, null, "bar")).toBe("foo bar");
  });

  it("returns empty string when no valid inputs", () => {
    expect(cn()).toBe("");
    expect(cn(false, undefined, null)).toBe("");
  });
});
