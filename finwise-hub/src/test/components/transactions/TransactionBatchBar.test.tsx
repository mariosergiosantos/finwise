import { beforeEach, describe, expect, it, vi } from "vitest";
import { createContext, useContext, type ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useBatchTransactions } from "@/hooks/useTransactions";
import { useToast } from "@/hooks/use-toast";
import { TransactionBatchBar } from "@/components/transactions/TransactionBatchBar";

vi.mock("@/hooks/useTransactions");
vi.mock("@/hooks/use-toast");
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({
    data: [
      { id: "cat-a", name: "Moradia", parentId: null },
      { id: "sub-a", name: "Aluguel", parentId: "cat-a" },
      { id: "cat-b", name: "Lazer", parentId: null },
    ],
  }),
}));

// O Select do Radix depende de recursos de ponteiro que o jsdom não tem: cada opção vira um botão.
const SelectContext = createContext<(value: string) => void>(() => undefined);
vi.mock("@/components/ui/select", () => ({
  Select: ({ onValueChange, children }: { onValueChange?: (value: string) => void; children: ReactNode }) => (
    <SelectContext.Provider value={onValueChange ?? (() => undefined)}><div>{children}</div></SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: { children: ReactNode }) => <div {...props}>{children}</div>,
  SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
  SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SelectItem: function SelectItem({ value, children }: { value: string; children: ReactNode }) {
    const onValueChange = useContext(SelectContext);
    return <button type="button" onClick={() => onValueChange(value)}>{children}</button>;
  },
}));

const toast = vi.fn();
const run = vi.fn();
const onClear = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useToast).mockReturnValue({ toast } as never);
  vi.mocked(useBatchTransactions).mockReturnValue({ mutateAsync: run, isPending: false } as never);
  run.mockResolvedValue({ done: 2, skipped: [] });
});

const bar = (ids: string[]) => render(<TransactionBatchBar ids={ids} onClear={onClear} />);

describe("TransactionBatchBar", () => {
  it("sem seleção, não aparece", () => {
    bar([]);
    expect(screen.queryByRole("region", { name: "Ações em lote" })).toBeNull();
  });

  it("diz quantas estão selecionadas, no singular e no plural", () => {
    const { unmount } = bar(["a"]);
    expect(screen.getByText("1 selecionada")).toBeInTheDocument();
    unmount();
    bar(["a", "b"]);
    expect(screen.getByText("2 selecionadas")).toBeInTheDocument();
  });

  it("limpar seleção chama onClear", async () => {
    bar(["a", "b"]);
    await userEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(onClear).toHaveBeenCalled();
  });

  describe("excluir", () => {
    it("pede confirmação com a contagem e só então exclui", async () => {
      bar(["a", "b"]);

      await userEvent.click(screen.getByRole("button", { name: "Excluir selecionadas" }));
      expect(screen.getByText("Excluir 2 transações?")).toBeInTheDocument();
      expect(run).not.toHaveBeenCalled();

      await userEvent.click(screen.getByRole("button", { name: "Excluir" }));

      await waitFor(() => expect(run).toHaveBeenCalledWith({ action: "delete", ids: ["a", "b"] }));
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "2 transações excluídas" }));
      expect(onClear).toHaveBeenCalled();
    });

    it("o que não pôde ser excluído aparece com o motivo, e o resto segue", async () => {
      run.mockResolvedValue({
        done: 1,
        skipped: [{ id: "b", reason: "readOnly" }, { id: "c", reason: "conflict" }],
      });
      bar(["a", "b", "c"]);

      await userEvent.click(screen.getByRole("button", { name: "Excluir selecionadas" }));
      await userEvent.click(screen.getByRole("button", { name: "Excluir" }));

      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({
            title: "1 transação excluída, 2 ignoradas",
            description: expect.stringMatching(/do banco não podem ser excluídas.*aporte ou resgate de investimento/s),
          }),
        ),
      );
    });

    it("falha de rede: avisa, mantém a seleção e não limpa", async () => {
      run.mockRejectedValue(new Error("rede"));
      bar(["a"]);

      await userEvent.click(screen.getByRole("button", { name: "Excluir selecionadas" }));
      await userEvent.click(screen.getByRole("button", { name: "Excluir" }));

      await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
      expect(onClear).not.toHaveBeenCalled();
    });
  });

  describe("mudar categoria", () => {
    it("só habilita depois de escolher categoria e subcategoria, e aplica nas selecionadas", async () => {
      bar(["a", "b"]);

      await userEvent.click(screen.getByRole("button", { name: "Mudar categoria" }));
      const apply = screen.getByRole("button", { name: "Aplicar" });
      expect(apply).toBeDisabled();

      await userEvent.click(screen.getByRole("button", { name: "Moradia" }));
      expect(apply).toBeDisabled();
      await userEvent.click(screen.getByRole("button", { name: "Aluguel" }));
      expect(apply).toBeEnabled();

      await userEvent.click(apply);

      await waitFor(() =>
        expect(run).toHaveBeenCalledWith({ action: "categorize", ids: ["a", "b"], categoryId: "cat-a", subCategoryId: "sub-a" }),
      );
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "2 transações recategorizadas" }));
      expect(onClear).toHaveBeenCalled();
    });

    it("pontas de transferência ignoradas aparecem no aviso", async () => {
      run.mockResolvedValue({ done: 1, skipped: [{ id: "b", reason: "transferLocked" }] });
      bar(["a", "b"]);

      await userEvent.click(screen.getByRole("button", { name: "Mudar categoria" }));
      await userEvent.click(screen.getByRole("button", { name: "Moradia" }));
      await userEvent.click(screen.getByRole("button", { name: "Aluguel" }));
      await userEvent.click(screen.getByRole("button", { name: "Aplicar" }));

      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({ title: "1 transação recategorizada, 1 ignorada", description: expect.stringMatching(/transferência/) }),
        ),
      );
    });
  });
});
