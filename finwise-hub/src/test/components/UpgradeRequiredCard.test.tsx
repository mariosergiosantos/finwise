import { beforeEach, describe, it, expect, vi } from "vitest";
import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { TrialOrPlansLink } from "@/components/StartTrialButton";
import { useAuth } from "@/hooks/useAuth";
import { useActivateTrial } from "@/hooks/useBillingPlans";

vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("@/hooks/useBillingPlans", () => ({ useActivateTrial: vi.fn() }));

const trialMutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false };

const freeUser = {
  id: "u1",
  email: "free@test.com",
  currentPlan: {
    planType: "FREE",
    effectivePlanType: "FREE",
    planName: "Gratuito",
    status: "ACTIVE",
    features: [],
    hadTrial: false,
    trialEndsAt: null,
    daysLeftInTrial: null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
  },
};
const triedUser = { ...freeUser, currentPlan: { ...freeUser.currentPlan, hadTrial: true } };

function asUser(user: unknown) {
  vi.mocked(useAuth).mockReturnValue({ user, loading: false } as never);
}

function renderCard(props: Partial<ComponentProps<typeof UpgradeRequiredCard>> = {}) {
  return render(
    <MemoryRouter>
      <UpgradeRequiredCard
        title="Investimentos disponíveis nos planos pagos"
        description="Faça upgrade para cadastrar investimentos."
        {...props}
      />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useActivateTrial).mockReturnValue(trialMutation as never);
  asUser(triedUser);
});

describe("UpgradeRequiredCard", () => {
  it("mostra título, descrição e o link para os planos", () => {
    renderCard();

    expect(screen.getByRole("heading", { name: "Investimentos disponíveis nos planos pagos" })).toBeInTheDocument();
    expect(screen.getByText("Faça upgrade para cadastrar investimentos.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver planos e fazer upgrade" })).toHaveAttribute("href", "/settings?tab=plan");
    expect(screen.queryByRole("button", { name: /grátis/ })).not.toBeInTheDocument();
  });

  it("na versão compacta vira um card de resumo com link curto", () => {
    renderCard({ compact: true, title: "Investimentos", description: "Disponível no plano Pro" });

    expect(screen.getByText("Investimentos")).toBeInTheDocument();
    expect(screen.getByText("Disponível no plano Pro")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/settings?tab=plan");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("para quem pode testar, o teste grátis é a ação principal e os planos ficam ao lado", async () => {
    asUser(freeUser);
    renderCard();

    await userEvent.click(screen.getByRole("button", { name: "Testar o Pro grátis por 7 dias" }));

    expect(trialMutation.mutate).toHaveBeenCalledWith("PRO");
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/settings?tab=plan");
    expect(screen.getByText(/Sem cartão\. Ao fim dos 7 dias/)).toBeInTheDocument();
  });

  it("na versão compacta, quem pode testar vê o atalho do teste", async () => {
    asUser(freeUser);
    renderCard({ compact: true, title: "Insights", description: "Disponível nos planos pagos" });

    await userEvent.click(screen.getByRole("button", { name: "Testar o Pro grátis por 7 dias" }));

    expect(trialMutation.mutate).toHaveBeenCalledWith("PRO");
    expect(screen.queryByRole("link", { name: "Ver planos" })).not.toBeInTheDocument();
  });

  it("sem sessão não oferece o teste", () => {
    asUser(null);
    renderCard();

    expect(screen.queryByRole("button", { name: /grátis/ })).not.toBeInTheDocument();
  });
});

describe("TrialOrPlansLink", () => {
  it("leva aos planos quem já usou o teste", () => {
    render(<MemoryRouter><TrialOrPlansLink /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/settings?tab=plan");
  });

  it("desabilita o botão enquanto o teste é ativado", () => {
    asUser(freeUser);
    vi.mocked(useActivateTrial).mockReturnValue({ ...trialMutation, isPending: true } as never);
    render(<MemoryRouter><TrialOrPlansLink /></MemoryRouter>);

    expect(screen.getByRole("button", { name: "Ativando..." })).toBeDisabled();
  });
});
