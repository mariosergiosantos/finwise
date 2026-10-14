import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InstitutionDialog } from "@/components/institutions/InstitutionDialog";
import { suggestSigla } from "@/components/institutions/institution-utils";

const toast = vi.fn();
const create = vi.fn();
const update = vi.fn();
const remove = vi.fn();

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/hooks/useInstitutions", () => ({
  useCreateInstitution: () => ({ mutateAsync: create, isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: update, isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: remove, isPending: false }),
}));

const nubank = { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("suggestSigla", () => {
  it("usa as 3 primeiras letras/números em maiúsculas, ignorando símbolos", () => {
    expect(suggestSigla("Nubank")).toBe("NUB");
    expect(suggestSigla("  b. b")).toBe("BB");
    expect(suggestSigla("")).toBe("");
  });
});

describe("InstitutionDialog — criar", () => {
  it("sugere a sigla pelo nome, salva e avisa quem chamou", async () => {
    create.mockResolvedValue({ ...nubank, sigla: "NUB" });
    const onSaved = vi.fn();
    const onOpenChange = vi.fn();
    render(<InstitutionDialog open onOpenChange={onOpenChange} onSaved={onSaved} />);

    await userEvent.type(screen.getByLabelText("Nome"), "Nubank");
    expect(screen.getByLabelText(/Sigla/)).toHaveValue("NUB");
    await userEvent.click(screen.getByRole("button", { name: "Cor #10b981" }));
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(create).toHaveBeenCalledWith({ name: "Nubank", sigla: "NUB", color: "#10b981" }));
    expect(onSaved).toHaveBeenCalledWith({ ...nubank, sigla: "NUB" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("button", { name: "Excluir instituição" })).not.toBeInTheDocument();
  });

  it("não sobrescreve uma sigla digitada à mão ao editar o nome", async () => {
    render(<InstitutionDialog open onOpenChange={vi.fn()} />);

    await userEvent.type(screen.getByLabelText(/Sigla/), "xy");
    await userEvent.type(screen.getByLabelText("Nome"), "Itaú");

    expect(screen.getByLabelText(/Sigla/)).toHaveValue("XY");
  });

  it("exige nome e sigla", async () => {
    render(<InstitutionDialog open onOpenChange={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect(create).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Preencha nome e sigla" }));
  });

  it("mostra a mensagem do backend quando falha (ex.: nome duplicado)", async () => {
    create.mockRejectedValue(new Error("Ja existe uma instituicao com este nome."));
    const onOpenChange = vi.fn();
    render(<InstitutionDialog open onOpenChange={onOpenChange} />);

    await userEvent.type(screen.getByLabelText("Nome"), "Nubank");
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ description: "Ja existe uma instituicao com este nome.", variant: "destructive" }),
      ),
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("InstitutionDialog — editar e excluir", () => {
  it("preenche os campos e atualiza", async () => {
    update.mockResolvedValue({ ...nubank, name: "Nubank Pro" });
    render(<InstitutionDialog open onOpenChange={vi.fn()} institution={nubank} />);

    expect(screen.getByLabelText("Nome")).toHaveValue("Nubank");
    await userEvent.clear(screen.getByLabelText("Nome"));
    await userEvent.type(screen.getByLabelText("Nome"), "Nubank Pro");
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({ id: "i-1", name: "Nubank Pro", sigla: "NU", color: "#6366f1" }),
    );
  });

  it("exclui depois de confirmar", async () => {
    remove.mockResolvedValue(undefined);
    const onOpenChange = vi.fn();
    render(<InstitutionDialog open onOpenChange={onOpenChange} institution={nubank} />);

    await userEvent.click(screen.getByRole("button", { name: "Excluir instituição" }));
    await userEvent.click(await screen.findByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(remove).toHaveBeenCalledWith("i-1"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("mantém aberto e avisa quando a exclusão é recusada (instituição com contas)", async () => {
    remove.mockRejectedValue(new Error("Instituicao possui contas vinculadas."));
    const onOpenChange = vi.fn();
    render(<InstitutionDialog open onOpenChange={onOpenChange} institution={nubank} />);

    await userEvent.click(screen.getByRole("button", { name: "Excluir instituição" }));
    await userEvent.click(await screen.findByRole("button", { name: "Excluir" }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Erro ao excluir instituição", description: "Instituicao possui contas vinculadas." }),
      ),
    );
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
