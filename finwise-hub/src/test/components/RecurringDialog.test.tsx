import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RecurringDialog } from "@/components/transactions/RecurringDialog";
import { useDeleteRecurring, useRecurring, useSetRecurringActive, type RecurringRule } from "@/hooks/useRecurring";

vi.mock("@/hooks/useRecurring");

const setActive = vi.fn();
const deleteRule = vi.fn();

function rule(overrides: Partial<RecurringRule> = {}): RecurringRule {
  return {
    id: "r1",
    description: "Aluguel",
    amount: 1500,
    type: "expense",
    categoryId: "c1",
    category: "Moradia",
    account: "Conta Corrente",
    dayOfMonth: 10,
    totalInstallments: null,
    generated: 2,
    nextDueDate: "2026-12-10T00:00:00.000Z",
    active: true,
    ...overrides,
  };
}

function renderDialog(rules: RecurringRule[] | undefined, isLoading = false) {
  vi.mocked(useRecurring).mockReturnValue({ data: rules, isLoading } as never);
  const onClose = vi.fn();
  render(<RecurringDialog open onClose={onClose} />);
  return onClose;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useSetRecurringActive).mockReturnValue({ mutate: setActive, isPending: false } as never);
  vi.mocked(useDeleteRecurring).mockReturnValue({ mutate: deleteRule, isPending: false } as never);
});

describe("RecurringDialog", () => {
  it("só busca a lista com o diálogo aberto", () => {
    renderDialog([]);
    expect(useRecurring).toHaveBeenCalledWith(true);
  });

  it("lista o fixo com dia do mês, categoria, conta, valor e a próxima data", () => {
    renderDialog([rule()]);

    expect(screen.getByText("Aluguel")).toBeInTheDocument();
    expect(screen.getByText(/Todo mês, dia 10 · Moradia · Conta Corrente/)).toBeInTheDocument();
    expect(screen.getByText("Próximo lançamento em 10/12/2026")).toBeInTheDocument();
    expect(screen.getByText(/1\.500,00/)).toBeInTheDocument();
  });

  it("mostra a receita com sinal de mais", () => {
    renderDialog([rule({ type: "income", description: "Salário", amount: 5000 })]);
    expect(screen.getByText(/^\+/)).toBeInTheDocument();
  });

  it("parcelado mostra em qual parcela está (a próxima a entrar) e não oferece pausar", () => {
    renderDialog([rule({ description: "Notebook", totalInstallments: 10, generated: 3, nextDueDate: "2026-12-14T00:00:00.000Z" })]);

    expect(screen.getByText(/Parcela 4 de 10/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pausar/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excluir Notebook" })).toBeInTheDocument();
  });

  it("parcelamento quitado vira 'Quitado' e não mostra próxima data", () => {
    renderDialog([rule({ description: "Geladeira", totalInstallments: 3, generated: 3, active: false })]);

    expect(screen.getByText("Quitado")).toBeInTheDocument();
    expect(screen.getByText(/Parcela 3 de 3/)).toBeInTheDocument();
    expect(screen.queryByText(/Próximo lançamento/)).not.toBeInTheDocument();
  });

  it("fixo pausado mostra o selo e oferece retomar", async () => {
    renderDialog([rule({ active: false })]);

    expect(screen.getByText("Pausado")).toBeInTheDocument();
    expect(screen.queryByText(/Próximo lançamento/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retomar Aluguel" }));
    expect(setActive).toHaveBeenCalledWith({ id: "r1", active: true });
  });

  it("pausar um fixo ativo", async () => {
    renderDialog([rule()]);

    await userEvent.click(screen.getByRole("button", { name: "Pausar Aluguel" }));

    expect(setActive).toHaveBeenCalledWith({ id: "r1", active: false });
  });

  it("excluir pede confirmação e explica que o que já foi lançado continua", async () => {
    renderDialog([rule()]);

    await userEvent.click(screen.getByRole("button", { name: "Excluir Aluguel" }));
    expect(screen.getByText("Excluir lançamento fixo")).toBeInTheDocument();
    expect(screen.getByText(/O que já foi lançado continua nas suas transações/)).toBeInTheDocument();
    expect(deleteRule).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Excluir" }));
    expect(deleteRule).toHaveBeenCalledWith("r1");
  });

  it("excluir parcelamento avisa que as parcelas que faltam deixam de ser lançadas", async () => {
    renderDialog([rule({ totalInstallments: 6 })]);

    await userEvent.click(screen.getByRole("button", { name: "Excluir Aluguel" }));

    expect(screen.getByText("Excluir parcelamento")).toBeInTheDocument();
    expect(screen.getByText(/parcelas que faltam deixam de ser lançadas/)).toBeInTheDocument();
  });

  it("sem lançamentos, explica para que serve", () => {
    renderDialog([]);
    expect(screen.getByText(/Nenhum lançamento fixo ou parcelado ainda/)).toBeInTheDocument();
  });

  it("sem dados ainda (erro ou vazio), trata como lista vazia", () => {
    renderDialog(undefined);
    expect(screen.getByText(/Nenhum lançamento fixo ou parcelado ainda/)).toBeInTheDocument();
  });

  it("enquanto carrega, mostra o esqueleto", () => {
    renderDialog(undefined, true);
    expect(document.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Nenhum lançamento/)).not.toBeInTheDocument();
  });

  it("desabilita o botão de pausar enquanto a mudança está em andamento", () => {
    vi.mocked(useSetRecurringActive).mockReturnValue({ mutate: setActive, isPending: true } as never);
    renderDialog([rule()]);

    expect(screen.getByRole("button", { name: "Pausar Aluguel" })).toBeDisabled();
  });
});
