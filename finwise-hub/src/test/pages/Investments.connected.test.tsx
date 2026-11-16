import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Investments from "@/pages/Investments";
import { useAuth } from "@/hooks/useAuth";
import {
  useCreateInvestment,
  useDeleteInvestment,
  useInvestments,
  useInvestmentsSummary,
  useUpdateInvestment,
} from "@/hooks/useInvestments";
import { useToast } from "@/hooks/use-toast";

const scope = vi.hoisted(() => ({ canShare: true }));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("recharts", () => ({
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: () => null,
  Legend: () => null,
}));
vi.mock("@/hooks/useDataScope", () => ({
  useDataScope: () => ({ scope: "self", isReadOnly: () => false, canShare: scope.canShare, ownerLabel: () => null, members: [], isFamilyAvailable: false }),
}));
vi.mock("@/hooks/useAccounts", () => ({
  useAccounts: () => ({ data: [{ id: "acc-it", name: "Investimentos", type: "investment", institutionId: "inst-it", institution: { id: "inst-it", name: "Itaú" } }] }),
  useOwnAccounts: () => ({ data: [] }),
}));
vi.mock("@/components/accounts/InvestmentAccountSelect", () => ({
  InvestmentAccountSelect: () => <div data-testid="account-select" />,
}));
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [], isLoading: false }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useInvestments");
vi.mock("@/hooks/use-toast");

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null }) as any;

const connected = (extra: Record<string, unknown> = {}) => ({
  id: "oc1", name: "CDB Itaú", type: "fixed_income", institution: "Itaú", source: "open_finance",
  amount: 1000, currentValue: 1100, startDate: "2026-01-10", status: "active", sharedWithFamily: false, ...extra,
});

describe("Investments — posição conectada ao banco", () => {
  const toast = vi.fn();
  const updateMutateAsync = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    scope.canShare = true;
    vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
    vi.mocked(useInvestments).mockReturnValue(
      q({ data: [connected(), { ...connected(), id: "oc2", name: "LCI Itaú", account_id: "acc-it" }], meta: { page: 1, limit: 20, total: 2 } }),
    );
    vi.mocked(useInvestmentsSummary).mockReturnValue(q({ totalInvested: 2000, totalCurrentValue: 2200, totalReturns: 200, returnPercentage: 10, count: 2, byType: {}, byInstitution: {} }));
    vi.mocked(useCreateInvestment).mockReturnValue({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);
    vi.mocked(useUpdateInvestment).mockReturnValue({ mutate: vi.fn(), mutateAsync: updateMutateAsync, isPending: false } as any);
    vi.mocked(useDeleteInvestment).mockReturnValue({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);
    vi.mocked(useToast).mockReturnValue({ toast } as any);
    updateMutateAsync.mockResolvedValue({});
  });

  const open = () => {
    const view = render(<MemoryRouter><Investments /></MemoryRouter>);
    fireEvent.click(view.container.querySelectorAll("svg.lucide-pencil")[0].closest("button") as HTMLElement);
    return view;
  };

  it("marca como Conectado, não oferece excluir e mostra a conta (ou que ela vem da sincronização)", () => {
    const { container } = render(<MemoryRouter><Investments /></MemoryRouter>);

    expect(screen.getAllByText("Conectado")).toHaveLength(2);
    expect(container.querySelector("svg.lucide-trash-2")).toBeNull();
    // Sem conta ainda: mostra a instituição e um selo de atualização pendente (com a explicação no tooltip).
    expect(screen.getAllByText("Itaú")).toHaveLength(1);
    const pending = screen.getByText("Atualização pendente");
    expect(pending).toHaveAttribute("title", expect.stringMatching(/Atualize a conexão do banco/));
    expect(screen.getAllByText("Atualização pendente")).toHaveLength(1);
    expect(screen.getByText("Investimentos · Itaú")).toBeInTheDocument();
  });

  it("ao editar, explica a origem e esconde os campos que a sincronização controla", async () => {
    open();

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Esta posição vem do seu banco/)).toBeInTheDocument();
    expect(within(dialog).queryByPlaceholderText("Ex: CDB Banco X")).not.toBeInTheDocument();
    expect(within(dialog).queryByTestId("account-select")).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("Compartilhar com a família")).toBeInTheDocument();
  });

  it("salva só o compartilhamento da posição conectada", async () => {
    open();

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("Compartilhar com a família"));
    fireEvent.click(within(dialog).getByRole("button", { name: /Salvar Altera/i }));

    await waitFor(() => expect(updateMutateAsync).toHaveBeenCalledTimes(1));
    expect(updateMutateAsync).toHaveBeenCalledWith({ id: "oc1", shared_with_family: true });
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/atualizado/i) });
  });

  it("sem plano de família não há o que salvar: fecha sem chamar a API", async () => {
    scope.canShare = false;
    open();

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Salvar Altera/i }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/atualizado/i) }));
    expect(updateMutateAsync).not.toHaveBeenCalled();
  });

  it("avisa quando a atualização falha", async () => {
    updateMutateAsync.mockRejectedValue(new Error("falhou"));
    open();

    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Salvar Altera/i }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({ title: "Erro ao atualizar investimento", variant: "destructive" }),
    );
  });
});
