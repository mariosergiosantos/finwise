import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { OnboardingWizard } from "@/components/onboarding/OnboardingWizard";
import { TransactionStep } from "@/components/onboarding/steps/TransactionStep";
import { useCreateAccount } from "@/hooks/useAccounts";
import { useCreateTransaction } from "@/hooks/useTransactions";
import { useUpsertBudget } from "@/hooks/useBudgets";
import { useUserCategories, useFlatCategories } from "@/hooks/useUserCategories";
import { useToast } from "@/hooks/use-toast";

vi.mock("@/hooks/useOpenFinance", () => ({
  useOpenFinanceConnections: () => ({ enabled: false, connections: [] }),
}));
vi.mock("@/hooks/useAccounts", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useAccounts")>("@/hooks/useAccounts");
  return { ...actual, useCreateAccount: vi.fn(), useAccounts: vi.fn(() => ({ data: [] })), useOwnAccounts: vi.fn(() => ({ data: [] })) };
});
vi.mock("@/components/institutions/InstitutionSelect", () => ({
  InstitutionSelect: ({ onChange }: { onChange: (id: string | null) => void }) => (
    <button type="button" onClick={() => onChange("inst-1")}>escolher-instituição</button>
  ),
}));
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [], isLoading: false }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useTransactions", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useTransactions")>("@/hooks/useTransactions");
  return { ...actual, useCreateTransaction: vi.fn() };
});
vi.mock("@/hooks/useBudgets", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useBudgets")>("@/hooks/useBudgets");
  return { ...actual, useUpsertBudget: vi.fn() };
});
vi.mock("@/hooks/useUserCategories", () => ({
  useUserCategories: vi.fn(),
  useFlatCategories: vi.fn(),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: vi.fn() }));

const toast = vi.fn();
const onStepCompleted = vi.fn();
const onClose = vi.fn();

const categories = [
  { id: "cat-1", name: "Alimentação", parentId: null, isSystem: true },
  { id: "cat-2", name: "Supermercado", parentId: "cat-1", isSystem: true },
];

function mutation(mutateAsync = vi.fn().mockResolvedValue({})) {
  return { mutateAsync, isPending: false } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useToast).mockReturnValue({ toast } as never);
  vi.mocked(useCreateAccount).mockReturnValue(mutation());
  vi.mocked(useCreateTransaction).mockReturnValue(mutation());
  vi.mocked(useUpsertBudget).mockReturnValue(mutation());
  vi.mocked(useUserCategories).mockReturnValue({ data: categories, isLoading: false } as never);
  vi.mocked(useFlatCategories).mockReturnValue({ data: categories } as never);
});

function renderStep(step: "account" | "categories" | "transaction" | "budget") {
  return render(<OnboardingWizard step={step} onClose={onClose} onStepCompleted={onStepCompleted} />);
}

describe("OnboardingWizard", () => {
  it("não renderiza nada sem passo aberto", () => {
    const { container } = render(<OnboardingWizard step={null} onClose={onClose} onStepCompleted={onStepCompleted} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("passo de conta", () => {
  it("cria a conta com a instituição escolhida, sem saldo informado, e conclui o passo", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({});
    vi.mocked(useCreateAccount).mockReturnValue(mutation(mutateAsync));
    renderStep("account");

    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Nubank" } });
    fireEvent.click(screen.getByRole("button", { name: "escolher-instituição" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    await waitFor(() => expect(onStepCompleted).toHaveBeenCalledWith("account"));
    // O saldo é opcional: deixado em branco, a conta nasce zerada e nada de saldo é enviado.
    expect(mutateAsync).toHaveBeenCalledWith({ name: "Nubank", type: "checking", institutionId: "inst-1" });
  });

  it("deixa informar o saldo atual da conta e o envia como openingBalance", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({});
    vi.mocked(useCreateAccount).mockReturnValue(mutation(mutateAsync));
    renderStep("account");

    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Nubank" } });
    fireEvent.click(screen.getByRole("button", { name: "escolher-instituição" }));
    fireEvent.change(screen.getByLabelText("Saldo atual (opcional)"), { target: { value: "1.500,50" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    await waitFor(() => expect(onStepCompleted).toHaveBeenCalledWith("account"));
    expect(mutateAsync).toHaveBeenCalledWith({ name: "Nubank", type: "checking", institutionId: "inst-1", openingBalance: 1500.5 });
  });

  it("não cria com um saldo que não é número", async () => {
    const mutateAsync = vi.fn();
    vi.mocked(useCreateAccount).mockReturnValue(mutation(mutateAsync));
    renderStep("account");

    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Nubank" } });
    fireEvent.click(screen.getByRole("button", { name: "escolher-instituição" }));
    fireEvent.change(screen.getByLabelText("Saldo atual (opcional)"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    expect(mutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ title: "Informe um valor válido, como 1.250,50", variant: "destructive" });
  });

  it("exige a instituição antes de criar", async () => {
    const mutateAsync = vi.fn();
    vi.mocked(useCreateAccount).mockReturnValue(mutation(mutateAsync));
    renderStep("account");

    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Carteira" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    expect(mutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ title: "Selecione a instituição", variant: "destructive" });
    expect(onStepCompleted).not.toHaveBeenCalled();
  });

  it("exige um nome antes de criar", async () => {
    const mutateAsync = vi.fn();
    vi.mocked(useCreateAccount).mockReturnValue(mutation(mutateAsync));
    renderStep("account");

    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    expect(mutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
    expect(onStepCompleted).not.toHaveBeenCalled();
  });

  it("mostra a mensagem do backend quando o plano bloqueia a criação", async () => {
    const mutateAsync = vi.fn().mockRejectedValue(new Error("Limite de 2 contas ativas atingido no plano atual."));
    vi.mocked(useCreateAccount).mockReturnValue(mutation(mutateAsync));
    renderStep("account");

    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Terceira conta" } });
    fireEvent.click(screen.getByRole("button", { name: "escolher-instituição" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ description: "Limite de 2 contas ativas atingido no plano atual." }),
      ),
    );
    expect(onStepCompleted).not.toHaveBeenCalled();
  });
});

describe("passo de categorias", () => {
  it("apresenta a regra 50-30-20 e as categorias existentes, sem criar nada", () => {
    renderStep("categories");

    expect(screen.getByText("50% Essencial")).toBeInTheDocument();
    expect(screen.getByText("30% Estilo de vida")).toBeInTheDocument();
    expect(screen.getByText("20% Futuro")).toBeInTheDocument();
    expect(screen.getByText("Alimentação")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Entendi" }));
    expect(onStepCompleted).toHaveBeenCalledWith("categories");
  });
});

describe("passo de transação", () => {
  it("exige descrição, valor e categoria", () => {
    const mutateAsync = vi.fn();
    vi.mocked(useCreateTransaction).mockReturnValue(mutation(mutateAsync));
    renderStep("transaction");

    fireEvent.click(screen.getByRole("button", { name: "Registrar transação" }));

    expect(mutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });

  it("mostra apenas categorias raiz no seletor", () => {
    renderStep("transaction");

    expect(screen.getByText("Escolha uma categoria")).toBeInTheDocument();
    expect(screen.queryByText("Supermercado")).not.toBeInTheDocument();
  });
});

describe("passo de orçamento", () => {
  it("exige categoria e limite", () => {
    const mutateAsync = vi.fn();
    vi.mocked(useUpsertBudget).mockReturnValue(mutation(mutateAsync));
    renderStep("budget");

    fireEvent.click(screen.getByRole("button", { name: "Criar orçamento" }));

    expect(mutateAsync).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
    expect(onStepCompleted).not.toHaveBeenCalled();
  });
});

describe("passo de transação: fatura do cartão", () => {
  it("não envia billingDate: quem calcula a fatura é o servidor", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({});
    vi.mocked(useCreateTransaction).mockReturnValue(mutation(mutateAsync));
    render(<TransactionStep onDone={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Mercado" } });
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "50,00" } });
    fireEvent.click(screen.getAllByRole("combobox")[1]);
    fireEvent.click(await screen.findByRole("option", { name: "Alimentação" }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar transação" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync.mock.calls[0][0]).not.toHaveProperty("billingDate");
  });
});
