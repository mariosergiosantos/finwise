import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GoalContributionsDialog } from "@/components/goals/GoalContributionsDialog";
import { useGoal, useDeleteContribution } from "@/hooks/useGoals";
import { useToast } from "@/hooks/use-toast";

vi.mock("@/hooks/useGoals");
vi.mock("@/hooks/use-toast");

const toast = vi.fn();
const deleteAsync = vi.fn();
const onClose = vi.fn();
const goal = { id: "g1", name: "Reserva de emergência" } as never;

const contribution = (id: string, amount: number, contributedAt: string, note: string | null = null) =>
  ({ id, goalId: "g1", userId: "u1", amount, note, contributedAt, createdAt: "", updatedAt: "" });

const detail = (contributions: unknown[]) =>
  ({ data: { id: "g1", name: "Reserva de emergência", contributions }, isLoading: false, isError: false, refetch: vi.fn() }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  deleteAsync.mockResolvedValue(undefined);
  vi.mocked(useToast).mockReturnValue({ toast } as never);
  vi.mocked(useDeleteContribution).mockReturnValue({ mutateAsync: deleteAsync, isPending: false } as never);
  vi.mocked(useGoal).mockReturnValue(
    detail([
      contribution("c1", 200, "2026-09-01T00:00:00.000Z", "13º"),
      contribution("c2", 500, "2026-10-15T00:00:00.000Z"),
    ]),
  );
});

const renderDialog = (readOnly = false) => render(<GoalContributionsDialog goal={goal} readOnly={readOnly} onClose={onClose} />);

describe("GoalContributionsDialog", () => {
  // Antes não havia onde ver os aportes de uma meta, nem como desfazer um que foi lançado por engano.
  it("lista os aportes do mais recente para o mais antigo, com valor, data e nota", async () => {
    renderDialog();

    const dialog = await screen.findByRole("dialog");
    const items = within(dialog).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(/500,00/);
    expect(items[0]).toHaveTextContent("15/10/2026");
    expect(items[1]).toHaveTextContent(/200,00/);
    expect(items[1]).toHaveTextContent("13º");
    expect(dialog).toHaveTextContent("Reserva de emergência");
  });

  it("mostra o carregamento", async () => {
    vi.mocked(useGoal).mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() } as never);
    renderDialog();

    expect(await screen.findByLabelText(/carregando aportes/i)).toBeInTheDocument();
  });

  it("mostra o erro com 'Tentar de novo', não uma lista vazia", async () => {
    const refetch = vi.fn();
    vi.mocked(useGoal).mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch } as never);
    renderDialog();

    expect(await screen.findByRole("alert")).toHaveTextContent(/não foi possível carregar os aportes/i);
    await userEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetch).toHaveBeenCalled();
  });

  it("sem aportes, explica", async () => {
    vi.mocked(useGoal).mockReturnValue(detail([]));
    renderDialog();

    expect(await screen.findByText(/nenhum aporte registrado/i)).toBeInTheDocument();
  });

  it("excluir pede confirmação e avisa que a movimentação de dinheiro também é desfeita", async () => {
    renderDialog();

    await userEvent.click(await screen.findByRole("button", { name: /excluir aporte de .*500,00/i }));

    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent(/movimentação entre contas/i);
    expect(confirm).toHaveTextContent(/desfeita/i);
    expect(deleteAsync).not.toHaveBeenCalled();

    await userEvent.click(within(confirm).getByRole("button", { name: "Excluir aporte" }));

    expect(deleteAsync).toHaveBeenCalledWith({ goalId: "g1", contributionId: "c2" });
    expect(toast).toHaveBeenCalledWith({ title: "Aporte excluído" });
  });

  it("cancelar não exclui nada", async () => {
    renderDialog();
    await userEvent.click(await screen.findByRole("button", { name: /excluir aporte de .*500,00/i }));

    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));

    expect(deleteAsync).not.toHaveBeenCalled();
  });

  it("mostra a mensagem do servidor quando a exclusão falha", async () => {
    deleteAsync.mockRejectedValue(new Error("Aporte não encontrado."));
    renderDialog();
    await userEvent.click(await screen.findByRole("button", { name: /excluir aporte de .*500,00/i }));

    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Excluir aporte" }));

    expect(toast).toHaveBeenCalledWith({
      title: "Não foi possível excluir o aporte",
      description: "Aporte não encontrado.",
      variant: "destructive",
    });
  });

  it("meta de outro membro (somente leitura) mostra os aportes sem opção de excluir", async () => {
    renderDialog(true);

    await screen.findByRole("dialog");
    expect(screen.queryByRole("button", { name: /excluir aporte/i })).toBeNull();
  });
});
