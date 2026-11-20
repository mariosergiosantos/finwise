import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { TrialEndedBanner } from "@/components/TrialEndedBanner";
import { useAuth } from "@/hooks/useAuth";

vi.mock("@/hooks/useAuth");

const DAY = 86_400_000;
const endedDaysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString();

function setUser(plan: Record<string, unknown> | null) {
  vi.mocked(useAuth).mockReturnValue({
    user: plan ? { id: "u1", email: "t@t.com", currentPlan: { planType: "FREE", effectivePlanType: "FREE", status: "ACTIVE", hadTrial: true, ...plan } } : null,
  } as never);
}
const renderBanner = () => render(<MemoryRouter><TrialEndedBanner /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("TrialEndedBanner", () => {
  // O teste termina "em silêncio" (o downgrade é aplicado na leitura): as telas pagas só voltavam a ficar trancadas.
  it("avisa que o teste terminou, com a data, e leva aos planos", () => {
    const endedAt = endedDaysAgo(2);
    setUser({ trialEndsAt: endedAt });
    renderBanner();

    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent(/seu teste grátis terminou em/i);
    expect(banner).toHaveTextContent(new Date(endedAt).toLocaleDateString("pt-BR"));
    expect(banner).toHaveTextContent(/plano gratuito/i);
    expect(screen.getByRole("link", { name: /ver planos/i })).toHaveAttribute("href", "/settings?tab=plan");
  });

  it.each([
    ["o teste ainda está rodando", { status: "TRIAL", trialEndsAt: new Date(Date.now() + DAY).toISOString() }],
    ["nunca houve teste", { hadTrial: false, trialEndsAt: null }],
    ["já tem plano pago", { planType: "PRO", effectivePlanType: "PRO", trialEndsAt: endedDaysAgo(1) }],
    ["tem plano pago pela família", { effectivePlanType: "FAMILY", trialEndsAt: endedDaysAgo(1) }],
    ["o teste acabou há mais de uma semana", { trialEndsAt: endedDaysAgo(8) }],
    ["a data do teste ainda é de hoje, no futuro", { trialEndsAt: new Date(Date.now() + 3600_000).toISOString() }],
  ])("não aparece quando %s", (_label, plan) => {
    setUser(plan);
    renderBanner();

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("sem usuário não aparece", () => {
    setUser(null);
    renderBanner();

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("dispensar esconde o aviso e vale só para este teste", async () => {
    const endedAt = endedDaysAgo(1);
    setUser({ trialEndsAt: endedAt });
    const { unmount } = renderBanner();

    await userEvent.click(screen.getByRole("button", { name: /dispensar/i }));
    expect(screen.queryByRole("status")).toBeNull();
    unmount();

    renderBanner();
    expect(screen.queryByRole("status")).toBeNull();

    // Um teste futuro, com outra data, volta a avisar.
    setUser({ trialEndsAt: endedDaysAgo(0.5) });
    render(<MemoryRouter><TrialEndedBanner /></MemoryRouter>);
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
  });
});
