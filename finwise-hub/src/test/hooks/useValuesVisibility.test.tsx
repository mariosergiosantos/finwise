import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  HIDDEN_VALUE_MASK,
  ValuesVisibilityProvider,
  maskCurrencyInText,
  useFormatCurrency,
  useMaskCurrencyText,
  useValuesVisibility,
} from "@/hooks/useValuesVisibility";
import { formatCurrency } from "@/lib/utils";

const wrapper = ({ children }: { children: ReactNode }) => (
  <ValuesVisibilityProvider>{children}</ValuesVisibilityProvider>
);

beforeEach(() => {
  localStorage.clear();
});

describe("useValuesVisibility", () => {
  it("sem provider mantém os valores visíveis e o toggle é inofensivo", () => {
    const { result } = renderHook(() => useValuesVisibility());

    expect(result.current.hidden).toBe(false);
    result.current.toggle();
  });

  it("alterna a visibilidade e persiste a escolha", () => {
    const { result } = renderHook(() => useValuesVisibility(), { wrapper });
    expect(result.current.hidden).toBe(false);

    act(() => result.current.toggle());
    expect(result.current.hidden).toBe(true);
    expect(localStorage.getItem("finwise-hide-values")).toBe("1");

    act(() => result.current.toggle());
    expect(result.current.hidden).toBe(false);
    expect(localStorage.getItem("finwise-hide-values")).toBe("0");
  });

  it("restaura a escolha salva", () => {
    localStorage.setItem("finwise-hide-values", "1");

    const { result } = renderHook(() => useValuesVisibility(), { wrapper });

    expect(result.current.hidden).toBe(true);
  });

  it("funciona sem localStorage disponível", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });

    const { result } = renderHook(() => useValuesVisibility(), { wrapper });
    expect(result.current.hidden).toBe(false);
    act(() => result.current.toggle());

    expect(result.current.hidden).toBe(true);
    getItem.mockRestore();
    setItem.mockRestore();
  });
});

describe("useFormatCurrency", () => {
  it("formata normalmente com os valores visíveis", () => {
    const { result } = renderHook(() => useFormatCurrency(), { wrapper });

    expect(result.current(1234.5)).toBe(formatCurrency(1234.5));
  });

  it("devolve a máscara quando os valores estão ocultos", () => {
    const { result } = renderHook(
      () => ({ format: useFormatCurrency(), visibility: useValuesVisibility() }),
      { wrapper },
    );

    act(() => result.current.visibility.toggle());

    expect(result.current.format(1234.5)).toBe(HIDDEN_VALUE_MASK);
    expect(result.current.format(0)).toBe(HIDDEN_VALUE_MASK);
  });
});

describe("maskCurrencyInText", () => {
  it.each([
    ["Você gastou R$ 1.234,56 em mercado.", `Você gastou ${HIDDEN_VALUE_MASK} em mercado.`],
    ["Gastou R$ 1.234,56, mais que antes", `Gastou ${HIDDEN_VALUE_MASK}, mais que antes`],
    ["Sobrou R$1234 no mês", `Sobrou ${HIDDEN_VALUE_MASK} no mês`],
    ["Economize R$ 1,5 mil por ano", `Economize ${HIDDEN_VALUE_MASK} por ano`],
    ["Patrimônio de R$ 2 milhões", `Patrimônio de ${HIDDEN_VALUE_MASK}`],
    ["Saldo R$ -300,00 hoje", `Saldo ${HIDDEN_VALUE_MASK} hoje`],
    ["Pagou 1.200 reais de aluguel", `Pagou ${HIDDEN_VALUE_MASK} de aluguel`],
    ["**R$ 10** e R$ 20", `**${HIDDEN_VALUE_MASK}** e ${HIDDEN_VALUE_MASK}`],
  ])("esconde o valor em %j", (text, expected) => {
    expect(maskCurrencyInText(text)).toBe(expected);
  });

  it("deixa em paz o que não é valor em reais", () => {
    const text = "Gastou 30% a mais em 12 compras, 3 meses seguidos.\n- item de lista";
    expect(maskCurrencyInText(text)).toBe(text);
  });
});

describe("useMaskCurrencyText", () => {
  it("devolve o texto como está com os valores visíveis e mascara quando ocultos", () => {
    const { result } = renderHook(
      () => ({ mask: useMaskCurrencyText(), visibility: useValuesVisibility() }),
      { wrapper },
    );

    expect(result.current.mask("Gastou R$ 10")).toBe("Gastou R$ 10");

    act(() => result.current.visibility.toggle());

    expect(result.current.mask("Gastou R$ 10")).toBe(`Gastou ${HIDDEN_VALUE_MASK}`);
  });
});
