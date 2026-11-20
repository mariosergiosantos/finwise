import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CompleteGoalDialog } from "@/components/goals/CompleteGoalDialog";
import { useCompleteGoal } from "@/hooks/useGoals";
import { useToast } from "@/hooks/use-toast";

vi.mock("@/hooks/useGoals");
vi.mock("@/hooks/use-toast");

const toast = vi.fn();
const completeAsync = vi.fn();
const onClose = vi.fn();
const goal = { id: "g1", name: "Reserva de emergência", currentAmount: 4000, targetAmount: 10000 } as never;

beforeEach(() => {
  vi.clearAllMocks();
  completeAsync.mockResolvedValue({});
  vi.mocked(useToast).mockReturnValue({ toast } as never);
  vi.mocked(useCompleteGoal).mockReturnValue({ mutateAsync: completeAsync, isPending: false } as never);
});

describe("CompleteGoalDialog", () => {
  it("pede confirmação e diz o que acontece, inclusive quando ainda não bateu o alvo", async () => {
    render(<CompleteGoalDialog goal={goal} onClose={onClose} />);

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Reserva de emergência");
    expect(dialog).toHaveTextContent(/ainda não chegou ao valor/i);
    expect(completeAsync).not.toHaveBeenCalled();
  });

  it("confirmar conclui a meta, avisa e fecha", async () => {
    render(<CompleteGoalDialog goal={goal} onClose={onClose} />);

    await userEvent.click(await screen.findByRole("button", { name: "Concluir meta" }));

    expect(completeAsync).toHaveBeenCalledWith("g1");
    expect(toast).toHaveBeenCalledWith({ title: "Meta concluída!" });
    expect(onClose).toHaveBeenCalled();
  });

  it("cancelar fecha sem concluir", async () => {
    render(<CompleteGoalDialog goal={goal} onClose={onClose} />);

    await userEvent.click(await screen.findByRole("button", { name: "Cancelar" }));

    expect(completeAsync).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("mostra a mensagem do servidor se falhar e não fecha", async () => {
    completeAsync.mockRejectedValue(new Error("Meta não encontrada."));
    render(<CompleteGoalDialog goal={goal} onClose={onClose} />);

    await userEvent.click(await screen.findByRole("button", { name: "Concluir meta" }));

    expect(toast).toHaveBeenCalledWith({ title: "Não foi possível concluir a meta", description: "Meta não encontrada.", variant: "destructive" });
    expect(onClose).not.toHaveBeenCalled();
  });
});
