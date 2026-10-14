import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  HIDDEN_VALUE_MASK,
  ValuesVisibilityProvider,
  useFormatCurrency,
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
