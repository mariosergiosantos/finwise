import { createContext, useContext, type ReactNode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Goals from "@/pages/Goals";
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
import { useToast } from "@/hooks/use-toast";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useGoals", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useGoals")>("@/hooks/useGoals");
  return {
    ...actual,
    useGoals: vi.fn(), useGoalsSummary: vi.fn(), useCreateGoal: vi.fn(), useUpdateGoal: vi.fn(),
    useArchiveGoal: vi.fn(), useUnarchiveGoal: vi.fn(), useDeleteGoal: vi.fn(), useAddContribution: vi.fn(),
  };
});
vi.mock("@/hooks/useAccounts", async () => ({
  ...(await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts")),
  useAccounts: () => ({ data: [], isLoading: false }),
  useOwnAccounts: () => ({
    data: [
      { id: "a-cc", name: "Corrente", source: "manual" },
      { id: "a-poup", name: "Poupança", source: "manual" },
      { id: "a-banco", name: "Banco conectado", source: "open_finance" },
      { id: "a-corretora", name: "Caixa da corretora", source: "manual", type: "investment" },
    ],
    isLoading: false,
  }),
}));
vi.mock("@/hooks/useUserCategories", () => ({ useFlatCategories: () => ({ data: [], isLoading: false }) }));
vi.mock("@/hooks/use-toast");

// O Select do Radix depende de recursos de ponteiro que o jsdom não tem: cada opção vira um botão.
const SelectContext = createContext<(value: string) => void>(() => undefined);
vi.mock("@/components/ui/select", () => ({
  Select: ({ onValueChange, children }: { onValueChange?: (value: string) => void; children: ReactNode }) => (
    <SelectContext.Provider value={onValueChange ?? (() => undefined)}><div>{children}</div></SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: { children: ReactNode }) => <div {...props}>{children}</div>,
  SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
  SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectItem: function SelectItem({ value, children }: { value: string; children: ReactNode }) {
    const onValueChange = useContext(SelectContext);
    return <button type="button" onClick={() => onValueChange(value)}>{children}</button>;
  },
}));

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null }) as never;

function goal(overrides: Record<string, unknown> = {}) {
  return {
    id: "g1", userId: "u1", name: "Reserva", description: null, type: "savings", targetAmount: 10000,
    startDate: "2026-01-01", targetDate: null, accountId: null, categoryId: null, color: null, icon: null,
    status: "active", completedAt: null, createdAt: "", updatedAt: "",
    currentAmount: 0, percentage: 0, remainingAmount: 10000, daysRemaining: null, isOverdue: false, ...overrides,
  };
}

const addMutateAsync = vi.fn();
const toast = vi.fn();

function setGoal(overrides: Record<string, unknown> = {}) {
  const g = goal(overrides);
  vi.mocked(useGoals).mockReturnValue(q([g]));
  vi.mocked(useGoalsSummary).mockReturnValue(q({ totalGoals: 1, activeCount: 1, completedCount: 0, totalCurrentAmount: 0, totalTargetAmount: 10000, goals: [g] }));
}

function openContribution(container: HTMLElement) {
  const button = container.querySelector("svg.lucide-coins")?.closest("button");
  if (!button) throw new Error("botão de aporte não encontrado");
  fireEvent.click(button);
}

beforeEach(() => {
  vi.clearAllMocks();
  addMutateAsync.mockResolvedValue({});
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false } as never);
  for (const hook of [useCreateGoal, useUpdateGoal, useArchiveGoal, useUnarchiveGoal, useDeleteGoal]) {
    vi.mocked(hook).mockReturnValue({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as never);
  }
  vi.mocked(useAddContribution).mockReturnValue({ mutate: vi.fn(), mutateAsync: addMutateAsync, isPending: false } as never);
  vi.mocked(useToast).mockReturnValue({ toast } as never);
  setGoal();
});

describe("Goals — aporte com conta de origem", () => {
  it("por padrão não move conta nenhuma: o envio leva fromAccountId nulo e o texto explica", async () => {
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);
    openContribution(container);

    expect(screen.getByText("Só soma no progresso da meta; nenhuma conta é alterada.")).toBeDefined();
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: /Registrar Aporte/i }));

    await waitFor(() => expect(addMutateAsync).toHaveBeenCalled());
    expect(addMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ goalId: "g1", amount: 500, fromAccountId: null }));
  });

  it("meta sem conta vinculada: escolher a origem vira reserva (não é gasto) e envia o id da conta", async () => {
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);
    openContribution(container);

    fireEvent.click(screen.getByRole("button", { name: "Corrente" }));
    expect(screen.getByText(/Sai da conta como reserva/)).toBeDefined();
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "250,50" } });
    fireEvent.click(screen.getByRole("button", { name: /Registrar Aporte/i }));

    await waitFor(() => expect(addMutateAsync).toHaveBeenCalled());
    expect(addMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ amount: 250.5, fromAccountId: "a-cc" }));
    expect(toast).toHaveBeenCalledWith({
      title: "Aporte registrado!",
      description: "O dinheiro saiu da conta escolhida e o saldo foi atualizado.",
    });
  });

  it("meta com conta vinculada: diz que vira transferência para ela e não oferece a própria conta nem a conectada ao banco", async () => {
    setGoal({ accountId: "a-poup" });
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);
    openContribution(container);

    // Como origem: só a Corrente. A conta da meta (Poupança) e a conectada ao banco ficam de fora.
    const dialogButtons = screen.getAllByRole("button").map((b) => b.textContent);
    expect(dialogButtons).toContain("Corrente");
    expect(dialogButtons.filter((t) => t === "Poupança")).toHaveLength(0);
    expect(dialogButtons).not.toContain("Banco conectado");
    // O caixa da corretora também fica de fora: esse dinheiro já entrou no Futuro ao ir para a corretora (PLAN-06).
    expect(dialogButtons.some((text) => text?.includes("Caixa da corretora"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Corrente" }));
    expect(screen.getByText("Vira uma transferência para Poupança: os dois saldos são atualizados e não conta como gasto.")).toBeDefined();
  });

  it("voltar para 'Nenhuma' desfaz a escolha", async () => {
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);
    openContribution(container);

    fireEvent.click(screen.getByRole("button", { name: "Corrente" }));
    fireEvent.click(screen.getByRole("button", { name: "Nenhuma (já estava guardado)" }));
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: /Registrar Aporte/i }));

    await waitFor(() => expect(addMutateAsync).toHaveBeenCalled());
    expect(addMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ fromAccountId: null }));
  });

  it("reabrir o diálogo começa de novo, sem herdar a conta da vez anterior", async () => {
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);
    openContribution(container);
    fireEvent.click(screen.getByRole("button", { name: "Corrente" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    openContribution(container);

    expect(screen.getByText("Só soma no progresso da meta; nenhuma conta é alterada.")).toBeDefined();
  });

  it("o texto de excluir meta avisa que o movimento de conta continua", async () => {
    const { container } = render(<MemoryRouter><Goals /></MemoryRouter>);
    const trash = container.querySelector('svg[class*="lucide-trash"]')?.closest("button");
    if (!trash) throw new Error("botão de excluir não encontrado");

    fireEvent.click(trash);

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("esse movimento continua nas suas transações como uma transferência comum");
  });
});
