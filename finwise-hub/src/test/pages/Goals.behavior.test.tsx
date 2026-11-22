import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Goals from "@/pages/Goals";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/api";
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
import { useToast } from "@/hooks/use-toast";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));

vi.mock("@/components/ui/alert-dialog", () => ({
  AlertDialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AlertDialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: { children: React.ReactNode }) => <h3>{children}</h3>,
  AlertDialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  AlertDialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogCancel: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
  AlertDialogAction: ({
    children,
    onClick,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
  }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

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
vi.mock("@/hooks/useAccounts", () => ({
  useAccounts: () => ({ data: [], isLoading: false }),
  useOwnAccounts: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/hooks/use-toast");

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);

const mockGoal = {
  id: "g1", userId: "u1", name: "Reserva de emergência", description: null, type: "savings",
  targetAmount: 10000, startDate: "2026-01-01", targetDate: "2026-12-31", accountId: null, categoryId: null,
  color: null, icon: null, status: "active", completedAt: null, createdAt: "", updatedAt: "",
  currentAmount: 4000, percentage: 40, remainingAmount: 6000, daysRemaining: 100, isOverdue: false,
};

const mockSummary = {
  totalGoals: 1, activeCount: 1, completedCount: 0, totalCurrentAmount: 4000, totalTargetAmount: 10000, goals: [mockGoal],
};

describe("Goals page — behavior", () => {
  const toast = vi.fn();
  const createMutateAsync = vi.fn();
  const updateMutateAsync = vi.fn();
  const archiveMutateAsync = vi.fn();
  const unarchiveMutateAsync = vi.fn();
  const deleteMutateAsync = vi.fn();
  const addContributionMutateAsync = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "test@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    vi.mocked(useGoals).mockReturnValue(q([mockGoal]));
    vi.mocked(useGoalsSummary).mockReturnValue(q(mockSummary));
    vi.mocked(useCreateGoal).mockReturnValue({ mutate: vi.fn(), mutateAsync: createMutateAsync, isPending: false } as any);
    vi.mocked(useUpdateGoal).mockReturnValue({ mutate: vi.fn(), mutateAsync: updateMutateAsync, isPending: false } as any);
    vi.mocked(useArchiveGoal).mockReturnValue({ mutate: vi.fn(), mutateAsync: archiveMutateAsync, isPending: false } as any);
    vi.mocked(useUnarchiveGoal).mockReturnValue({ mutate: vi.fn(), mutateAsync: unarchiveMutateAsync, isPending: false } as any);
    vi.mocked(useDeleteGoal).mockReturnValue({ mutate: vi.fn(), mutateAsync: deleteMutateAsync, isPending: false } as any);
    vi.mocked(useAddContribution).mockReturnValue({ mutate: vi.fn(), mutateAsync: addContributionMutateAsync, isPending: false } as any);
    vi.mocked(useToast).mockReturnValue({ toast } as any);
  });

  it("creates a new goal", async () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: /Nova Meta/i }));
    fireEvent.change(screen.getByPlaceholderText("Ex.: Reserva de emergência"), { target: { value: "Viagem" } });
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "3000" } });

    fireEvent.click(screen.getByRole("button", { name: /Criar Meta/i }));

    await waitFor(() => expect(createMutateAsync).toHaveBeenCalled());
    expect(createMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Viagem", targetAmount: 3000, type: "savings" }),
    );
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/criada/i) });
  });

  it("edit form shows the deadline as dd/mm/aaaa when the API sends a full ISO timestamp, and keeps it on save", async () => {
    // A API devolve DateTime do Prisma ("2026-12-31T00:00:00.000Z"), nao so a data.
    const isoGoal = { ...mockGoal, targetDate: "2026-12-31T00:00:00.000Z" };
    vi.mocked(useGoals).mockReturnValue(q([isoGoal]));
    vi.mocked(useGoalsSummary).mockReturnValue(q({ ...mockSummary, goals: [isoGoal] }));
    render(<MemoryRouter><Goals /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Editar meta Reserva de emergência" }));

    expect(screen.getByDisplayValue("31/12/2026")).toBeDefined();
    expect(screen.queryByDisplayValue(/T00:00/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Salvar/i }));
    await waitFor(() => expect(updateMutateAsync).toHaveBeenCalled());
    expect(updateMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ id: "g1", targetDate: "2026-12-31" }));
  });

  it("shows a validation error when name or target amount is missing", async () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: /Nova Meta/i }));
    fireEvent.click(screen.getByRole("button", { name: /Criar Meta/i }));

    expect(createMutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });

  it("shows a destructive toast when creation fails (e.g. limite de plano atingido)", async () => {
    createMutateAsync.mockRejectedValueOnce(new Error("Limite de 2 metas ativas atingido no plano atual."));
    render(<MemoryRouter><Goals /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: /Nova Meta/i }));
    fireEvent.change(screen.getByPlaceholderText("Ex.: Reserva de emergência"), { target: { value: "Carro" } });
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: /Criar Meta/i }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Limite de 2 metas ativas atingido no plano atual.", variant: "destructive" }),
    ));
  });

  it("um 402 de limite vira aviso de plano com atalho para os planos, não erro genérico", async () => {
    createMutateAsync.mockRejectedValueOnce(
      new ApiError("Limite", 402, { featureKey: "goals_active", current: 2, limit: 2 }),
    );
    render(<MemoryRouter><Goals /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: /Nova Meta/i }));
    fireEvent.change(screen.getByPlaceholderText("Ex.: Reserva de emergência"), { target: { value: "Carro" } });
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: /Criar Meta/i }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Limite do plano atingido",
        description: "Seu plano permite até 2 metas ativas. Faça upgrade para continuar.",
      }),
    ));
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });

  it("entende o valor alvo com separador de milhar (1.250,50)", async () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: /Nova Meta/i }));
    fireEvent.change(screen.getByPlaceholderText("Ex.: Reserva de emergência"), { target: { value: "Viagem" } });
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "1.250,50" } });
    fireEvent.click(screen.getByRole("button", { name: /Criar Meta/i }));

    await waitFor(() => expect(createMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ targetAmount: 1250.5 }),
    ));
  });

  it("edits an existing goal", async () => {
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);

    const editButton = container.querySelector("svg.lucide-pencil")?.closest("button");
    if (!editButton) throw new Error("Edit button not found");
    fireEvent.click(editButton);

    fireEvent.change(screen.getByDisplayValue("Reserva de emergência"), { target: { value: "Reserva ajustada" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar Altera/i }));

    await waitFor(() => expect(updateMutateAsync).toHaveBeenCalled());
    expect(updateMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ id: "g1", name: "Reserva ajustada" }));
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/atualizada/i) });
  });

  it("archives an active goal and unarchives it back", async () => {
    const { container, rerender } = render(<MemoryRouter><Goals /></MemoryRouter>);

    const archiveButton = container.querySelector("svg.lucide-archive")?.closest("button");
    if (!archiveButton) throw new Error("Archive button not found");
    fireEvent.click(archiveButton);

    await waitFor(() => expect(archiveMutateAsync).toHaveBeenCalledWith("g1"));
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/arquivada/i) });

    vi.mocked(useGoals).mockReturnValue(q([{ ...mockGoal, status: "archived" }]));
    rerender(<MemoryRouter><Goals /></MemoryRouter>);

    const unarchiveButton = container.querySelector("svg.lucide-archive-restore")?.closest("button");
    if (!unarchiveButton) throw new Error("Unarchive button not found");
    fireEvent.click(unarchiveButton);

    await waitFor(() => expect(unarchiveMutateAsync).toHaveBeenCalledWith("g1"));
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/reativada/i) });
  });

  it("shows a destructive toast when archive toggle fails", async () => {
    archiveMutateAsync.mockRejectedValueOnce(new Error("falhou"));
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);

    const archiveButton = container.querySelector("svg.lucide-archive")?.closest("button");
    if (!archiveButton) throw new Error("Archive button not found");
    fireEvent.click(archiveButton);

    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/erro/i), variant: "destructive" }));
  });

  it("deletes a goal and shows feedback", async () => {
    render(<MemoryRouter><Goals /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(deleteMutateAsync).toHaveBeenCalledWith("g1"));
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/exclu/i) });
  });

  it("shows a destructive toast when deletion fails", async () => {
    deleteMutateAsync.mockRejectedValueOnce(new Error("Meta possui aportes vinculados."));
    render(<MemoryRouter><Goals /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Meta possui aportes vinculados.", variant: "destructive" }),
    ));
  });

  it("registers a manual contribution", async () => {
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);

    const contributeButton = container.querySelector("svg.lucide-coins")?.closest("button");
    if (!contributeButton) throw new Error("Contribute button not found");
    fireEvent.click(contributeButton);

    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: /Registrar Aporte/i }));

    await waitFor(() => expect(addContributionMutateAsync).toHaveBeenCalled());
    expect(addContributionMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ goalId: "g1", amount: 500 }),
    );
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/registrado/i) });
  });

  it("shows a validation error when contribution amount is missing", async () => {
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);

    const contributeButton = container.querySelector("svg.lucide-coins")?.closest("button");
    if (!contributeButton) throw new Error("Contribute button not found");
    fireEvent.click(contributeButton);

    fireEvent.click(screen.getByRole("button", { name: /Registrar Aporte/i }));

    expect(addContributionMutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });

  it("shows a destructive toast when contribution fails (e.g. meta de progresso derivado)", async () => {
    addContributionMutateAsync.mockRejectedValueOnce(new Error("Esta meta calcula o progresso automaticamente."));
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);

    const contributeButton = container.querySelector("svg.lucide-coins")?.closest("button");
    if (!contributeButton) throw new Error("Contribute button not found");
    fireEvent.click(contributeButton);

    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: /Registrar Aporte/i }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Esta meta calcula o progresso automaticamente.", variant: "destructive" }),
    ));
  });

  it("renders a completed, overdue and archived goal with derived-type styling", async () => {
    vi.mocked(useGoals).mockReturnValue(q([
      { ...mockGoal, id: "g2", type: "spending_limit", status: "active", percentage: 120, daysRemaining: -5, isOverdue: true },
      { ...mockGoal, id: "g3", status: "completed", completedAt: "2026-06-01" },
      { ...mockGoal, id: "g4", status: "archived" },
      { ...mockGoal, id: "g5", type: "income", percentage: 75, daysRemaining: null },
    ]));

    render(<MemoryRouter><Goals /></MemoryRouter>);

    expect(screen.getAllByText(/Reserva de emergência/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Estourado/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Concluída/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Arquivada/i)).toBeInTheDocument();
    expect(screen.getByText(/Quase lá/i)).toBeInTheDocument();
    expect(screen.getByText(/vencido/i)).toBeInTheDocument();
    expect(screen.getByText(/Sem prazo definido/i)).toBeInTheDocument();
  });
  it("mostra 'Vence hoje' no dia do prazo, sem 'vencido' nem '0 dia(s)' (PLAN-03)", () => {
    vi.mocked(useGoals).mockReturnValue(q([{ ...mockGoal, daysRemaining: 0, isOverdue: false }]));

    render(<MemoryRouter><Goals /></MemoryRouter>);

    expect(screen.getByText("Vence hoje")).toBeInTheDocument();
    expect(screen.queryByText(/0 dia\(s\)/)).not.toBeInTheDocument();
  });
});
