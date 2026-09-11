import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OnboardingChecklist } from "@/components/onboarding/OnboardingChecklist";
import { useAuth, type OnboardingState } from "@/hooks/useAuth";
import { useAccountsSummary } from "@/hooks/useAccounts";
import { useBudgets } from "@/hooks/useBudgets";
import { useTransactions } from "@/hooks/useTransactions";
import { useCompleteOnboardingStep, useDismissOnboarding } from "@/hooks/useOnboarding";

vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useOnboarding", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useOnboarding")>("@/hooks/useOnboarding");
  return { ...actual, useCompleteOnboardingStep: vi.fn(), useDismissOnboarding: vi.fn() };
});
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useAccountsSummary: vi.fn(), useAccounts: vi.fn(() => ({ data: [] })) };
});
vi.mock("@/hooks/useBudgets", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useBudgets")>("@/hooks/useBudgets");
  return { ...actual, useBudgets: vi.fn(), useUpsertBudget: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })) };
});
vi.mock("@/hooks/useTransactions", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useTransactions")>("@/hooks/useTransactions");
  return { ...actual, useTransactions: vi.fn(), useCreateTransaction: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })) };
});
vi.mock("@/hooks/useUserCategories", () => ({
  useUserCategories: vi.fn(() => ({ data: [], isLoading: false })),
  useFlatCategories: vi.fn(() => ({ data: [] })),
}));

const completeMutate = vi.fn();
const dismissMutate = vi.fn();

function setOnboarding(onboarding: OnboardingState | undefined, user: unknown = { id: "u1", email: "t@t.com" }) {
  vi.mocked(useAuth).mockReturnValue({
    user: user ? { ...(user as object), onboarding } : null,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    refreshUser: vi.fn(),
  } as never);
}

const empty: OnboardingState = { completedSteps: [], completedAt: null, dismissedAt: null };

beforeEach(() => {
  vi.clearAllMocks();
  setOnboarding(empty);
  vi.mocked(useAccountsSummary).mockReturnValue({ data: { totalBalance: 0, accounts: [] } } as never);
  vi.mocked(useBudgets).mockReturnValue({ data: [] } as never);
  vi.mocked(useTransactions).mockReturnValue({ data: { data: [], meta: { page: 1, limit: 1, total: 0 } } } as never);
  vi.mocked(useCompleteOnboardingStep).mockReturnValue({ mutate: completeMutate, isPending: false } as never);
  vi.mocked(useDismissOnboarding).mockReturnValue({ mutate: dismissMutate, isPending: false } as never);
});

describe("OnboardingChecklist", () => {
  it("mostra os quatro passos e nenhum progresso para um usuário novo", () => {
    render(<OnboardingChecklist />);

    expect(screen.getByText("Primeiros passos")).toBeInTheDocument();
    expect(screen.getByText("0 de 4")).toBeInTheDocument();
    expect(screen.getByText("Cadastre sua primeira conta")).toBeInTheDocument();
    expect(screen.getByText("Conheça suas categorias")).toBeInTheDocument();
    expect(screen.getByText("Lance sua primeira transação")).toBeInTheDocument();
    expect(screen.getByText("Defina seu primeiro orçamento")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Abrir" })).toHaveLength(4);
  });

  it("não renderiza nada quando o onboarding já foi concluído", () => {
    setOnboarding({ ...empty, completedAt: "2026-09-11T10:00:00.000Z" });

    const { container } = render(<OnboardingChecklist />);

    expect(container).toBeEmptyDOMElement();
  });

  it("não renderiza nada quando o checklist foi dispensado, mesmo com passos pendentes", () => {
    setOnboarding({ ...empty, dismissedAt: "2026-09-11T10:00:00.000Z" });

    const { container } = render(<OnboardingChecklist />);

    expect(container).toBeEmptyDOMElement();
  });

  it("não renderiza nada sem usuário autenticado", () => {
    setOnboarding(undefined, null);

    const { container } = render(<OnboardingChecklist />);

    expect(container).toBeEmptyDOMElement();
  });

  it("conta como concluído o passo marcado no servidor", () => {
    setOnboarding({ ...empty, completedSteps: ["categories"] });

    render(<OnboardingChecklist />);

    expect(screen.getByText("1 de 4")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Abrir" })).toHaveLength(3);
  });

  it("conta como concluídos os passos que o usuário já fez fora do wizard", () => {
    vi.mocked(useAccountsSummary).mockReturnValue({
      data: { totalBalance: 10, accounts: [{ id: "a1" }] },
    } as never);
    vi.mocked(useTransactions).mockReturnValue({
      data: { data: [], meta: { page: 1, limit: 1, total: 7 } },
    } as never);
    vi.mocked(useBudgets).mockReturnValue({ data: [{ id: "b1" }] } as never);

    render(<OnboardingChecklist />);

    expect(screen.getByText("3 de 4")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Abrir" })).toHaveLength(1);
  });

  it("dispensa o checklist ao clicar em Dispensar", () => {
    render(<OnboardingChecklist />);

    fireEvent.click(screen.getByRole("button", { name: "Dispensar" }));

    expect(dismissMutate).toHaveBeenCalled();
  });

  it("oferece Concluir no lugar de Dispensar quando todos os passos estão prontos", () => {
    setOnboarding({ ...empty, completedSteps: ["account", "categories", "transaction", "budget"] });

    render(<OnboardingChecklist />);

    expect(screen.getByText("Tudo pronto! Seu FinWise já está configurado.")).toBeInTheDocument();
    expect(screen.getByText("4 de 4")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Abrir" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Concluir" }));
    expect(dismissMutate).toHaveBeenCalled();
  });

  it("abre o wizard no passo escolhido", () => {
    render(<OnboardingChecklist />);

    fireEvent.click(screen.getAllByRole("button", { name: "Abrir" })[1]);

    expect(screen.getByText("Suas categorias já estão prontas")).toBeInTheDocument();
  });

  it("marca o passo no servidor quando o wizard conclui", () => {
    render(<OnboardingChecklist />);

    fireEvent.click(screen.getAllByRole("button", { name: "Abrir" })[1]);
    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));

    expect(completeMutate).toHaveBeenCalledWith("categories");
    expect(screen.queryByText("Suas categorias já estão prontas")).not.toBeInTheDocument();
  });
});
