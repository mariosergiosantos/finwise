import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { TrialEndingBanner } from "@/components/TrialEndingBanner";
import { useAuth } from "@/hooks/useAuth";

vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));

const TRIAL_ENDS_AT = "2026-11-16T12:00:00.000Z";

function asTrialUser(overrides: Record<string, unknown> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    user: {
      id: "u1",
      email: "t@t.com",
      currentPlan: {
        planType: "PRO",
        effectivePlanType: "PRO",
        planName: "Pro ✦",
        status: "TRIAL",
        features: [],
        hadTrial: true,
        trialEndsAt: TRIAL_ENDS_AT,
        daysLeftInTrial: 2,
        isFamilyMember: false,
        familyGroupId: null,
        isFamilyOwner: false,
        ...overrides,
      },
    },
    loading: false,
  } as never);
}

function renderBanner() {
  return render(
    <MemoryRouter>
      <TrialEndingBanner />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("TrialEndingBanner", () => {
  it("nos dois últimos dias avisa o fim, diz que não há cobrança e leva para assinar", () => {
    asTrialUser();
    renderBanner();

    expect(
      screen.getByText("Seu teste grátis do Pro termina em 2 dias. Depois disso você volta para o Gratuito, sem cobrança."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Assinar agora" })).toHaveAttribute("href", "/settings?tab=plan");
  });

  it("no último dia fala em menos de 24 horas e usa o nome do plano Família", () => {
    asTrialUser({ planType: "FAMILY", effectivePlanType: "FAMILY", daysLeftInTrial: 1 });
    renderBanner();

    expect(screen.getByText(/Seu teste grátis do Família termina em menos de 24 horas\./)).toBeInTheDocument();
  });

  it.each([
    ["faltando mais de 2 dias", { daysLeftInTrial: 5 }],
    ["fora do teste", { status: "ACTIVE" }],
    ["sem data de fim", { trialEndsAt: null }],
    ["sem dias calculados", { daysLeftInTrial: null }],
  ])("não aparece %s", (_label, overrides) => {
    asTrialUser(overrides);
    const { container } = renderBanner();
    expect(container).toBeEmptyDOMElement();
  });

  it("não aparece sem sessão", () => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false } as never);
    const { container } = renderBanner();
    expect(container).toBeEmptyDOMElement();
  });

  it("dispensar esconde o aviso e lembra disso para este teste", async () => {
    asTrialUser();
    const { unmount } = renderBanner();

    await userEvent.click(screen.getByRole("button", { name: "Dispensar aviso" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    unmount();
    renderBanner();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("um teste novo volta a mostrar o aviso mesmo com o anterior dispensado", () => {
    window.localStorage.setItem("finwise-trial-banner-dismissed", "2025-01-01T00:00:00.000Z");
    asTrialUser();
    renderBanner();

    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("funciona sem localStorage disponível", async () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    asTrialUser();
    renderBanner();

    await userEvent.click(screen.getByRole("button", { name: "Dispensar aviso" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    getItem.mockRestore();
    setItem.mockRestore();
  });
});
