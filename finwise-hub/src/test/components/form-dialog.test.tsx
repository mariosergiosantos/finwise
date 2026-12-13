import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FormDialog } from "@/components/ui/form-dialog";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent } from "@/components/ui/alert-dialog";

describe("FormDialog", () => {
  it("mantém DialogContent dentro da largura e altura da viewport com rolagem", () => {
    render(<Dialog open><DialogContent>Conteúdo</DialogContent></Dialog>);
    const content = screen.getByRole("dialog");

    expect(content).toHaveClass("w-[calc(100%-2rem)]", "max-h-[90dvh]", "overflow-y-auto", "rounded-lg");
    expect(content).toHaveClass("[&>*]:min-w-0");
  });

  it("aplica limites responsivos ao AlertDialogContent", () => {
    render(<AlertDialog open><AlertDialogContent>Confirmação</AlertDialogContent></AlertDialog>);
    const content = screen.getByRole("alertdialog");

    expect(content).toHaveClass("w-[calc(100%-2rem)]", "max-h-[90dvh]", "overflow-y-auto", "rounded-lg");
    expect(content).toHaveClass("[&>*]:min-w-0");
  });

  it("mantém o formulário ajustado à viewport e estreita seus filhos", () => {
    render(<FormDialog open onOpenChange={vi.fn()} title="T" onSubmit={vi.fn()} submitLabel="Salvar"><span /></FormDialog>);

    expect(screen.getByRole("dialog")).toHaveClass("w-[calc(100%-2rem)]", "max-h-[90dvh]", "overflow-y-auto");
    expect(screen.getByRole("dialog").querySelector("form")).toHaveClass("min-w-0");
  });

  it("renderiza título, descrição e envia pelo botão de confirmar", () => {
    const onSubmit = vi.fn();
    render(
      <FormDialog open onOpenChange={vi.fn()} title="Nova Conta" description="Cadastre uma conta" onSubmit={onSubmit} submitLabel="Criar Conta">
        <input aria-label="nome" />
      </FormDialog>,
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Nova Conta")).toBeInTheDocument();
    expect(screen.getByText("Cadastre uma conta")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Criar Conta" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("envia com Enter dentro do formulário", () => {
    const onSubmit = vi.fn();
    render(
      <FormDialog open onOpenChange={vi.fn()} title="T" onSubmit={onSubmit} submitLabel="Salvar">
        <input aria-label="nome" />
      </FormDialog>,
    );

    fireEvent.submit(screen.getByLabelText("nome"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("Cancelar fecha o diálogo", () => {
    const onOpenChange = vi.fn();
    render(
      <FormDialog open onOpenChange={onOpenChange} title="T" onSubmit={vi.fn()} submitLabel="Salvar">
        <span />
      </FormDialog>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("mostra estado de envio e desabilita os botões", () => {
    render(
      <FormDialog open onOpenChange={vi.fn()} title="T" onSubmit={vi.fn()} submitLabel="Salvar" submitting>
        <span />
      </FormDialog>,
    );

    expect(screen.getByRole("button", { name: "Salvando..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  });

  it("renderiza a ação destrutiva no rodapé", () => {
    render(
      <FormDialog
        open
        onOpenChange={vi.fn()}
        title="T"
        onSubmit={vi.fn()}
        submitLabel="Salvar"
        destructiveAction={<button type="button">Excluir</button>}
      >
        <span />
      </FormDialog>,
    );

    expect(screen.getByRole("button", { name: "Excluir" })).toBeInTheDocument();
  });

  it("não propaga o submit para um FormDialog pai (dialog dentro de dialog)", () => {
    const outerSubmit = vi.fn();
    const innerSubmit = vi.fn();

    function Nested() {
      const [innerOpen] = useState(true);
      return (
        <FormDialog open onOpenChange={vi.fn()} title="Externo" onSubmit={outerSubmit} submitLabel="Salvar externo">
          <FormDialog open={innerOpen} onOpenChange={vi.fn()} title="Interno" onSubmit={innerSubmit} submitLabel="Salvar interno">
            <input aria-label="campo interno" />
          </FormDialog>
        </FormDialog>
      );
    }

    render(<Nested />);
    fireEvent.submit(screen.getByLabelText("campo interno"));

    expect(innerSubmit).toHaveBeenCalledTimes(1);
    expect(outerSubmit).not.toHaveBeenCalled();
  });
});
