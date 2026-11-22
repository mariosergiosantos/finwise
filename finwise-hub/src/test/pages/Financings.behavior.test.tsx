import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Financings from "@/pages/Financings";
import { useAuth } from "@/hooks/useAuth";
import {
  useCreateFinancing,
  useDeleteFinancing,
  useUpdateFinancing,
  useFinancings,
  useFinancingsSummary,
  useUpdateFinancingBalance,
} from "@/hooks/useFinancings";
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

vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [], isLoading: false }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
// A visão familiar é decidida por useDataScope; aqui cada teste escolhe o que é somente leitura.
const scopeMock = vi.hoisted(() => ({
  value: { ownerLabel: () => null, isReadOnly: (_id?: string | null) => false, canShare: false } as Record<string, unknown>,
}));
vi.mock("@/hooks/useDataScope", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useDataScope")>("@/hooks/useDataScope");
  return { ...actual, useDataScope: () => scopeMock.value };
});
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useFinancings");
vi.mock("@/hooks/use-toast");

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);

describe("Financings page — behavior", () => {
  const toast = vi.fn();
  const createMutateAsync = vi.fn();
  const deleteMutateAsync = vi.fn();
  const balanceMutateAsync = vi.fn();
  const updateMutateAsync = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    scopeMock.value = { ownerLabel: () => null, isReadOnly: () => false, canShare: false };
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "test@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    vi.mocked(useFinancings).mockReturnValue(
      q({
        data: [
          {
            id: "f1",
            name: "Financiamento Carro",
            type: "vehicle",
            institution: "Itau",
            total_amount: 40000,
            outstanding_amount: 30000,
            monthly_payment: 1200,
            interest_rate: 11.5,
            installments_total: 36,
            installments_paid: 6,
            start_date: "2026-01-10T00:00:00.000Z",
            end_date: "2029-01-10T00:00:00.000Z",
            description: "Carro da família",
            status: "active",
          },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    vi.mocked(useFinancingsSummary).mockReturnValue(
      q({
        totalDebt: 40000,
        totalMonthlyPayment: 1200,
        totalPaid: 7200,
        totalInstallmentsRemaining: 30,
      }),
    );
    vi.mocked(useCreateFinancing).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: createMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useDeleteFinancing).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: deleteMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useUpdateFinancing).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: updateMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useUpdateFinancingBalance).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: balanceMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useToast).mockReturnValue({ toast } as any);
  });

  it("creates a financing from the form", async () => {
    render(
      <MemoryRouter>
        <Financings />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Novo Financiamento/i }));

    fireEvent.change(screen.getByPlaceholderText("Ex: Financiamento Casa"), { target: { value: "Apartamento" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[0], { target: { value: "150000" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[2], { target: { value: "1200" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[3], { target: { value: "9,5" } });
    fireEvent.change(screen.getByPlaceholderText("48"), { target: { value: "120" } });
    fireEvent.change(screen.getByRole("dialog").querySelectorAll("input")[8], { target: { value: "2036-01-10" } });

    fireEvent.click(screen.getByRole("button", { name: /Criar Financiamento/i }));

    await waitFor(() => expect(createMutateAsync).toHaveBeenCalled());
    expect(createMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Apartamento",
        institution: null,
        total_amount: 150000,
        monthly_payment: 1200,
        interest_rate: 9.5,
        installments_total: 120,
        outstanding_amount: 150000,
      }),
    );
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/criado/i) });
  });

  it("deletes a financing", async () => {
    render(
      <MemoryRouter>
        <Financings />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(deleteMutateAsync).toHaveBeenCalledWith("f1"));
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/exclu/i) });
  });

  it("não oferece mais pagar parcela: o pagamento aparece nas transações da conta", () => {
    render(<MemoryRouter><Financings /></MemoryRouter>);

    expect(screen.queryByRole("button", { name: /Pagar parcela/i })).toBeNull();
  });

  it("atualiza o saldo devedor pelo diálogo próprio, com os dados atuais", async () => {
    balanceMutateAsync.mockResolvedValue({});
    render(<MemoryRouter><Financings /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: /Atualizar saldo/i }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Atualizar saldo devedor");
    expect(screen.getByLabelText("Saldo devedor (R$)")).toHaveValue("30000");

    fireEvent.change(screen.getByLabelText("Saldo devedor (R$)"), { target: { value: "29000" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(balanceMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ id: "f1", outstanding_amount: 29000 })),
    );
  });

  it("financiamento conectado ao banco não tem editar, atualizar saldo nem excluir", () => {
    vi.mocked(useFinancings).mockReturnValue(
      q({
        data: [{ id: "f9", name: "Do banco", type: "vehicle", source: "open_finance", total_amount: 1, outstanding_amount: 1, monthly_payment: 1, installments_total: 2, installments_paid: 0, start_date: "2026-01-01", status: "active" }],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    render(<MemoryRouter><Financings /></MemoryRouter>);

    expect(screen.getByText(/Atualizado pelo seu banco/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Editar Do banco/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Atualizar saldo/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Excluir Do banco/i })).toBeNull();
  });

  it("edita um financiamento: abre com os dados atuais, salva no PUT e não cria outro", async () => {
    updateMutateAsync.mockResolvedValue({});
    render(<MemoryRouter><Financings /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Editar Financiamento Carro" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Editar Financiamento");
    expect(screen.getByPlaceholderText("Ex: Financiamento Casa")).toHaveValue("Financiamento Carro");
    expect(screen.getAllByPlaceholderText("0,00")[0]).toHaveValue("40000");
    expect(screen.getAllByPlaceholderText("0,00")[1]).toHaveValue("30000");
    expect(screen.getAllByPlaceholderText("0,00")[3]).toHaveValue("11,5");
    expect(screen.getByPlaceholderText("48")).toHaveValue(36);
    expect(screen.getByPlaceholderText("Observações")).toHaveValue("Carro da família");

    // Corrige o saldo devedor com vírgula, como a pessoa digitaria.
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[1], { target: { value: "28.500,75" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar Alterações" }));

    await waitFor(() => expect(updateMutateAsync).toHaveBeenCalled());
    expect(updateMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "f1",
        name: "Financiamento Carro",
        total_amount: 40000,
        outstanding_amount: 28500.75,
        monthly_payment: 1200,
        interest_rate: 11.5,
        installments_total: 36,
        installments_paid: 6,
        start_date: "2026-01-10",
        end_date: "2029-01-10",
        description: "Carro da família",
      }),
    );
    expect(createMutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/atualizado/i) });
  });

  it("avisa quando a edição falha, com o motivo que a API deu, e mantém o diálogo aberto", async () => {
    updateMutateAsync.mockRejectedValue(new Error("As parcelas pagas nao podem passar do total de parcelas."));
    render(<MemoryRouter><Financings /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Editar Financiamento Carro" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar Alterações" }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith({
      title: "Erro ao atualizar financiamento",
      description: "As parcelas pagas nao podem passar do total de parcelas.",
      variant: "destructive",
    }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("sem motivo legível, a falha ao criar pede para tentar de novo", async () => {
    createMutateAsync.mockRejectedValue("falha");
    render(<MemoryRouter><Financings /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: /Novo Financiamento/i }));
    fireEvent.change(screen.getByPlaceholderText("Ex: Financiamento Casa"), { target: { value: "Apartamento" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[0], { target: { value: "150000" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[2], { target: { value: "1200" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[3], { target: { value: "9,5" } });
    fireEvent.change(screen.getByPlaceholderText("48"), { target: { value: "120" } });
    fireEvent.change(screen.getByRole("dialog").querySelectorAll("input")[8], { target: { value: "2036-01-10" } });
    fireEvent.click(screen.getByRole("button", { name: /Criar Financiamento/i }));

    await waitFor(() => expect(toast).toHaveBeenCalledWith({
      title: "Erro ao criar financiamento",
      description: "Tente novamente mais tarde.",
      variant: "destructive",
    }));
  });

  it("depois de editar, 'Novo Financiamento' abre vazio (sem herdar os dados da edição)", async () => {
    render(<MemoryRouter><Financings /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Editar Financiamento Carro" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /Novo Financiamento/i }));

    expect(screen.getByRole("dialog")).toHaveTextContent("Novo Financiamento");
    expect(screen.getByPlaceholderText("Ex: Financiamento Casa")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Criar Financiamento" })).toBeInTheDocument();
  });

  it("quem só vê (visão familiar) não tem o botão de editar", () => {
    vi.mocked(useFinancings).mockReturnValue(
      q({
        data: [{ id: "f2", userId: "partner", name: "Do parceiro", type: "personal", total_amount: 1, outstanding_amount: 1, monthly_payment: 1, installments_total: 1, installments_paid: 0, start_date: "2026-01-01", status: "active" }],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    scopeMock.value = { ...scopeMock.value, isReadOnly: (id?: string | null) => id === "partner" };
    render(<MemoryRouter><Financings /></MemoryRouter>);

    expect(screen.queryByRole("button", { name: /Editar Do parceiro/ })).toBeNull();
  });
});
