import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Budgets from "@/pages/Budgets";
import { useAuth } from "@/hooks/useAuth";
import { useBudgets, useBudgetSpending, useDeleteBudget, useUpsertBudget } from "@/hooks/useBudgets";
import { useToast } from "@/hooks/use-toast";
import { currentPeriod, previousPeriod } from "@/lib/period";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useBudgets");
vi.mock("@/hooks/use-toast");

const flat = vi.hoisted(() => ({
  data: [
    { id: "c-alim", name: "Alimentação", parentId: null },
    { id: "s-super", name: "Supermercado", parentId: "c-alim" },
    { id: "c-trans", name: "Transporte", parentId: null },
    { id: "c-lazer", name: "Lazer", parentId: null },
  ] as unknown[],
}));
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({ data: flat.data, isLoading: false }),
}));

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null }) as any;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false } as never);
  vi.mocked(useBudgets).mockReturnValue(q([{ id: "b1", categoryId: "c-alim", category: "Alimentação", monthlyLimit: 500 }]));
  vi.mocked(useBudgetSpending).mockReturnValue(q({}));
  vi.mocked(useUpsertBudget).mockReturnValue({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as never);
  vi.mocked(useDeleteBudget).mockReturnValue({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as never);
  vi.mocked(useToast).mockReturnValue({ toast: vi.fn() } as never);
});

async function openCategories() {
  render(<MemoryRouter><Budgets /></MemoryRouter>);
  await userEvent.click(screen.getByRole("button", { name: /novo orçamento/i }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(dialog.querySelector('[role="combobox"]') as HTMLElement);
  return screen.findAllByRole("option");
}

describe("Budgets — Novo Orçamento: categorias oferecidas", () => {
  // Antes, o select listava todas (inclusive as que já têm orçamento, e as subcategorias), e criar
  // numa categoria já orçada sobrescrevia o limite em silêncio dizendo "criado".
  it("não oferece categoria que já tem orçamento", async () => {
    const options = await openCategories();

    expect(options.map((o) => o.textContent)).not.toContain("Alimentação");
  });

  // O gasto do orçamento é somado pela categoria-raiz, então uma subcategoria nunca acumularia nada.
  it("só oferece categorias-raiz, não subcategorias", async () => {
    const options = await openCategories();

    expect(options.map((o) => o.textContent)).toEqual(["Transporte", "Lazer"]);
  });

  it("quando todas já têm orçamento, avisa em vez de abrir uma lista vazia", async () => {
    vi.mocked(useBudgets).mockReturnValue(q([
      { id: "b1", categoryId: "c-alim", category: "Alimentação", monthlyLimit: 500 },
      { id: "b2", categoryId: "c-trans", category: "Transporte", monthlyLimit: 300 },
      { id: "b3", categoryId: "c-lazer", category: "Lazer", monthlyLimit: 200 },
    ]));
    const options = await openCategories();

    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent(/todas as categorias já têm orçamento/i);
  });
});

describe("Budgets — navegação por mês", () => {
  const lastCall = (hook: typeof useBudgets | typeof useBudgetSpending) => {
    const { calls } = vi.mocked(hook).mock;
    return calls[calls.length - 1];
  };

  // O backend guarda o histórico (cada limite vale do mês dele em diante), mas a tela só mostrava o mês corrente.
  it("começa no mês atual, com o navegador padrão e a criação de orçamentos", () => {
    render(<MemoryRouter><Budgets /></MemoryRouter>);

    const current = currentPeriod();
    expect(screen.getByRole("group", { name: "Período" })).toBeInTheDocument();
    expect(lastCall(useBudgets)).toEqual([current.month, current.year]);
    expect(lastCall(useBudgetSpending)).toEqual([current.month, current.year]);
    expect(screen.getByRole("button", { name: /novo orçamento/i })).toBeInTheDocument();
  });

  it("voltar um mês mostra os limites e o gasto daquele mês", async () => {
    render(<MemoryRouter><Budgets /></MemoryRouter>);

    await userEvent.click(screen.getByRole("button", { name: "Mês anterior" }));

    const previous = previousPeriod(currentPeriod());
    expect(lastCall(useBudgets)).toEqual([previous.month, previous.year]);
    expect(lastCall(useBudgetSpending)).toEqual([previous.month, previous.year]);
  });

  // Criar/editar vale "a partir do mês atual": fazê-lo olhando outro mês enganaria.
  it("fora do mês atual é só consulta: explica e não oferece criar nem editar", async () => {
    render(<MemoryRouter><Budgets /></MemoryRouter>);

    await userEvent.click(screen.getByRole("button", { name: "Mês anterior" }));

    expect(screen.getByRole("note")).toHaveTextContent(/somente consulta/i);
    expect(screen.queryByRole("button", { name: /novo orçamento/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /editar/i })).toBeNull();
  });

  it("voltar ao mês atual devolve a edição", async () => {
    render(<MemoryRouter><Budgets /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Mês anterior" }));

    await userEvent.click(screen.getByRole("button", { name: "Mês atual" }));

    expect(screen.getByRole("button", { name: /novo orçamento/i })).toBeInTheDocument();
    expect(screen.queryByRole("note")).toBeNull();
  });
});

describe("Budgets — link para as transações da categoria", () => {
  // Antes os cartões de orçamento não levavam a lugar nenhum: para ver o que estourou, era preciso ir a Transações e filtrar à mão.
  it("o nome da categoria leva às despesas dela", () => {
    render(<MemoryRouter><Budgets /></MemoryRouter>);

    expect(screen.getByRole("link", { name: "Alimentação" })).toHaveAttribute("href", "/transactions?categoria=c-alim&tipo=despesa");
  });

  it("em outro mês, leva às despesas daquele mês", async () => {
    render(<MemoryRouter><Budgets /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Mês anterior" }));

    const previous = previousPeriod(currentPeriod());
    const mes = `${previous.year}-${String(previous.month).padStart(2, "0")}`;
    expect(screen.getByRole("link", { name: "Alimentação" })).toHaveAttribute("href", `/transactions?categoria=c-alim&tipo=despesa&mes=${mes}`);
  });
});
