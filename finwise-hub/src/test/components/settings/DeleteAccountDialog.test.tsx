import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { DeleteAccountDialog } from "@/components/settings/DeleteAccountDialog";
import { useDeleteAccount } from "@/hooks/usePrivacy";

vi.mock("@/hooks/usePrivacy");

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mockNavigate };
});

const mutateAsync = vi.fn();

function renderDialog() {
  return render(<MemoryRouter><DeleteAccountDialog /></MemoryRouter>);
}

async function openDialog() {
  await userEvent.click(screen.getByRole("button", { name: "Excluir minha conta" }));
  return screen.findByRole("alertdialog");
}

beforeEach(() => {
  vi.clearAllMocks();
  mutateAsync.mockResolvedValue(undefined);
  vi.mocked(useDeleteAccount).mockReturnValue({ mutateAsync, isPending: false } as never);
});

describe("DeleteAccountDialog", () => {
  it("diz o que vai acontecer: assinatura cancelada, desconexão agora, apagamento em 30 dias e retenção legal", async () => {
    renderDialog();

    const dialog = await openDialog();

    expect(dialog).toHaveTextContent("irreversível");
    expect(dialog).toHaveTextContent("assinatura paga, ela será cancelada");
    expect(dialog).toHaveTextContent("a conta não é excluída");
    expect(dialog).toHaveTextContent("30 dias");
    expect(dialog).toHaveTextContent("registros que a lei exige guardar");
  });

  it("só habilita o botão depois de digitar EXCLUIR", async () => {
    renderDialog();
    const dialog = await openDialog();
    const confirm = dialog.querySelector("button.bg-destructive") as HTMLButtonElement;

    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/digite/i), "excluir");
    expect(confirm).toBeDisabled();

    await userEvent.clear(screen.getByLabelText(/digite/i));
    await userEvent.type(screen.getByLabelText(/digite/i), "EXCLUIR");
    expect(confirm).toBeEnabled();
  });

  it("confirmando, exclui e leva para o login", async () => {
    renderDialog();
    const dialog = await openDialog();
    await userEvent.type(screen.getByLabelText(/digite/i), "EXCLUIR");

    await userEvent.click(dialog.querySelector("button.bg-destructive") as HTMLButtonElement);

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mockNavigate).toHaveBeenCalledWith("/auth", { replace: true });
  });

  it("se a exclusão falhar (ex.: billing fora do ar), mantém o diálogo e não navega", async () => {
    mutateAsync.mockRejectedValue(new Error("503"));
    renderDialog();
    const dialog = await openDialog();
    await userEvent.type(screen.getByLabelText(/digite/i), "EXCLUIR");

    await userEvent.click(dialog.querySelector("button.bg-destructive") as HTMLButtonElement);

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});
