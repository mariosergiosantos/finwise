import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  useGoals,
  useGoalsSummary,
  useCreateGoal,
  useUpdateGoal,
  useArchiveGoal,
  useUnarchiveGoal,
  useDeleteGoal,
  useAddContribution,
} from "@/hooks/useGoals";
import { useAccounts } from "@/hooks/useAccounts";
import { useFlatCategories } from "@/hooks/useUserCategories";
import Goals from "@/pages/Goals";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("@/components/goals/GoalContributionsDialog", () => ({ GoalContributionsDialog: ({ goal }: { goal: { name: string } }) => <div data-testid="contributions-dialog">{goal.name}</div> }));
vi.mock("@/components/goals/CompleteGoalDialog", () => ({ CompleteGoalDialog: ({ goal }: { goal: { name: string } }) => <div data-testid="complete-dialog">{goal.name}</div> }));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useGoals", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useGoals")>("@/hooks/useGoals");
  return {
    ...actual,
    useGoals: vi.fn(),
    useGoalsSummary: vi.fn(),
    useCreateGoal: vi.fn(),
    useUpdateGoal: vi.fn(),
    useArchiveGoal: vi.fn(),
    useUnarchiveGoal: vi.fn(),
    useDeleteGoal: vi.fn(),
    useAddContribution: vi.fn(),
  };
});
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useAccounts: vi.fn(), useOwnAccounts: vi.fn(() => ({ data: [] })) };
});
vi.mock("@/hooks/useUserCategories", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useUserCategories")>("@/hooks/useUserCategories");
  return { ...actual, useFlatCategories: vi.fn() };
});

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const mockUser = { id: "u1", email: "test@test.com" };
const mockGoals = [
  {
    id: "g1", userId: "u1", name: "Reserva de emergência", description: null, type: "savings",
    targetAmount: 10000, startDate: "2026-01-01", targetDate: "2026-12-31", accountId: null, categoryId: null,
    color: null, icon: null, status: "active", completedAt: null, createdAt: "", updatedAt: "",
    currentAmount: 4000, percentage: 40, remainingAmount: 6000, daysRemaining: 100, isOverdue: false,
  },
  {
    id: "g2", userId: "u1", name: "Quitar cartão", description: null, type: "debt_payoff",
    targetAmount: 2000, startDate: "2026-01-01", targetDate: null, accountId: null, categoryId: null,
    color: null, icon: null, status: "completed", completedAt: "2026-06-01", createdAt: "", updatedAt: "",
    currentAmount: 2000, percentage: 100, remainingAmount: 0, daysRemaining: null, isOverdue: false,
  },
];
const mockSummary = {
  totalGoals: 2, activeCount: 1, completedCount: 1, totalCurrentAmount: 4000, totalTargetAmount: 10000, goals: mockGoals,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useGoals).mockReturnValue(q(mockGoals));
  vi.mocked(useGoalsSummary).mockReturnValue(q(mockSummary));
  vi.mocked(useCreateGoal).mockReturnValue(m());
  vi.mocked(useUpdateGoal).mockReturnValue(m());
  vi.mocked(useArchiveGoal).mockReturnValue(m());
  vi.mocked(useUnarchiveGoal).mockReturnValue(m());
  vi.mocked(useDeleteGoal).mockReturnValue(m());
  vi.mocked(useAddContribution).mockReturnValue(m());
  vi.mocked(useAccounts).mockReturnValue(q([]));
  vi.mocked(useFlatCategories).mockReturnValue(q([]));
});

describe("Goals page — smoke tests", () => {
  it("renders without crashing", () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);
    expect(screen.getByTestId("layout")).toBeDefined();
  });

  it("renders goal list when data is loaded", () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);
    expect(screen.getByText("Reserva de emergência")).toBeDefined();
    expect(screen.getByText("Quitar cartão")).toBeDefined();
  });

  it("renders total current amount from summary", () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);
    expect(document.body.innerHTML).toContain("4.000");
  });

  it("renders loading state", () => {
    vi.mocked(useGoals).mockReturnValue({ data: undefined, isLoading: true } as any);
    vi.mocked(useGoalsSummary).mockReturnValue({ data: undefined, isLoading: true } as any);
    render(<MemoryRouter><Goals /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders empty state when no goals exist", () => {
    vi.mocked(useGoals).mockReturnValue(q([]));
    render(<MemoryRouter><Goals /></MemoryRouter>);
    expect(screen.getByText(/Nenhuma meta cadastrada/i)).toBeDefined();
  });
});


describe("Goals page — falha ao carregar", () => {
  // Antes a falha aparecia como "Nenhuma meta cadastrada", e a pessoa achava que tinha perdido o que cadastrou.
  it("mostra o erro com 'Tentar de novo' em vez de 'Nenhuma meta cadastrada'", () => {
    const refetch = vi.fn();
    vi.mocked(useGoals).mockReturnValue(({ data: undefined, isLoading: false, isError: true, error: new Error("boom"), refetch } as any));
    render(<MemoryRouter><Goals /></MemoryRouter>);

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar as metas/i);
    expect(screen.queryByText("Nenhuma meta cadastrada")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe("Goals page — aportes e concluir", () => {
  const spendingLimit = {
    id: "g3", userId: "u1", name: "Limite de lazer", description: null, type: "spending_limit",
    targetAmount: 500, startDate: "2026-01-01", targetDate: null, accountId: null, categoryId: "c1",
    color: null, icon: null, status: "active", completedAt: null, createdAt: "", updatedAt: "",
    currentAmount: 100, percentage: 20, remainingAmount: 400, daysRemaining: null, isOverdue: false,
  };

  it("meta manual tem o histórico de aportes, que abre o diálogo da meta", () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Ver aportes de Reserva de emergência" }));

    expect(screen.getByTestId("contributions-dialog")).toHaveTextContent("Reserva de emergência");
  });

  it("meta que não recebe aportes (limite de gasto) não tem histórico nem concluir", () => {
    vi.mocked(useGoals).mockReturnValue(q([spendingLimit]));
    render(<MemoryRouter><Goals /></MemoryRouter>);

    expect(screen.queryByRole("button", { name: /ver aportes/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /concluir meta/i })).toBeNull();
  });

  it("só a meta manual ativa pode ser concluída à mão; a já concluída não", () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);

    expect(screen.getByRole("button", { name: "Concluir meta Reserva de emergência" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Concluir meta Quitar cartão" })).toBeNull();
  });

  it("concluir abre a confirmação da meta escolhida", () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Concluir meta Reserva de emergência" }));

    expect(screen.getByTestId("complete-dialog")).toHaveTextContent("Reserva de emergência");
  });

  it("os botões de ícone têm nome acessível", () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);

    for (const name of ["Registrar aporte em Reserva de emergência", "Editar meta Reserva de emergência", "Arquivar meta Reserva de emergência", "Excluir meta Reserva de emergência"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });
});
