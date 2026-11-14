import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { type ReactNode, type ReactElement } from "react";
import { ApiError } from "@/lib/api";
import { usePlanLimitToast } from "@/hooks/usePlanLimitToast";
import { useToast } from "@/hooks/use-toast";

vi.mock("@/hooks/use-toast");

const toast = vi.fn();

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter initialEntries={["/budgets"]}>
      <Routes>
        <Route path="/budgets" element={<>{children}</>} />
        <Route path="/settings" element={<p>Página de planos</p>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useToast).mockReturnValue({ toast } as never);
});

describe("usePlanLimitToast", () => {
  it("mostra o aviso de limite e responde true para um 402", () => {
    const { result } = renderHook(() => usePlanLimitToast(), { wrapper });

    const handled = result.current(new ApiError("Limite", 402, { featureKey: "budgets_active", limit: 3 }));

    expect(handled).toBe(true);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Limite do plano atingido",
        description: "Seu plano permite até 3 orçamentos. Faça upgrade para continuar.",
      }),
    );
  });

  it("o botão do aviso leva para a aba Plano", () => {
    function Probe() {
      const show = usePlanLimitToast();
      return (
        <button type="button" onClick={() => show(new ApiError("x", 402, null))}>
          disparar
        </button>
      );
    }
    render(<Probe />, { wrapper });
    fireEvent.click(screen.getByText("disparar"));

    const action = toast.mock.calls[0][0].action as ReactElement<{ onClick: () => void; altText: string }>;
    expect(action.props.altText).toBe("Ver planos");
    act(() => action.props.onClick());

    expect(screen.getByText("Página de planos")).toBeInTheDocument();
  });

  it("ignora erros que não são de plano", () => {
    const { result } = renderHook(() => usePlanLimitToast(), { wrapper });

    expect(result.current(new Error("Falha de rede"))).toBe(false);
    expect(toast).not.toHaveBeenCalled();
  });
});
