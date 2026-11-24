import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LaunchCouponDialog } from "@/components/landing/LaunchCouponDialog";

function renderDialog() {
  return render(
    <MemoryRouter>
      <LaunchCouponDialog />
    </MemoryRouter>,
  );
}

describe("LaunchCouponDialog", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("não aparece de imediato e abre depois do atraso", () => {
    renderDialog();
    expect(screen.queryByText(/30% de desconto/i)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(screen.getByText(/30% de desconto para você/i)).toBeTruthy();
    expect(screen.getByText(/próximos 30 minutos/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /quero meu desconto/i }).getAttribute("href")).toBe(
      "/auth?tab=register",
    );
  });

  it("fecha em 'Agora não'", () => {
    renderDialog();
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    fireEvent.click(screen.getByRole("button", { name: /agora não/i }));
    expect(screen.queryByText(/30% de desconto para você/i)).toBeNull();
  });

  it("conta o tempo restante e fecha quando acaba", () => {
    renderDialog();
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(screen.getByLabelText(/tempo restante/i).textContent).toMatch(/^(29|30):/);
    act(() => {
      vi.advanceTimersByTime(30 * 60 * 1000);
    });
    expect(screen.queryByText(/30% de desconto para você/i)).toBeNull();
  });

  it("não reabre depois de o prazo vencer", () => {
    sessionStorage.setItem("finwise-launch-coupon-deadline", String(Date.now() - 1000));
    renderDialog();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByText(/30% de desconto para você/i)).toBeNull();
  });
});
