import { describe, it, expect } from "vitest";
import { act, render, renderHook, screen } from "@testing-library/react";
import { PeriodProvider, usePeriod } from "@/hooks/usePeriod";
import { currentPeriod } from "@/lib/period";

describe("usePeriod", () => {
  it("começa no mês atual", () => {
    const { result } = renderHook(() => usePeriod(), { wrapper: PeriodProvider });

    expect(result.current.period).toEqual(currentPeriod());
  });

  // Antes cada tela tinha o seu próprio estado: sair do Dashboard em outubro e abrir Transações voltava para o mês atual.
  it("é compartilhado entre telas dentro do mesmo provider", () => {
    function Screen({ name }: { name: string }) {
      const { period, setPeriod } = usePeriod();
      return (
        <div>
          <span data-testid={name}>{period.month}/{period.year}</span>
          <button onClick={() => setPeriod({ month: 3, year: 2025 })}>{name}-muda</button>
        </div>
      );
    }
    render(<PeriodProvider><Screen name="dashboard" /><Screen name="transacoes" /></PeriodProvider>);

    act(() => screen.getByText("dashboard-muda").click());

    expect(screen.getByTestId("transacoes")).toHaveTextContent("3/2025");
  });

  it("sem provider (testes e telas isoladas) cai num estado próprio, sem quebrar", () => {
    const { result } = renderHook(() => usePeriod());

    act(() => result.current.setPeriod({ month: 2, year: 2025 }));

    expect(result.current.period).toEqual({ month: 2, year: 2025 });
  });
});
