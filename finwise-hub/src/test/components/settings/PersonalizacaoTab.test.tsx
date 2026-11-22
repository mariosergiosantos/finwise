import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PersonalizacaoTab } from "@/components/settings/PersonalizacaoTab";

const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

vi.mock("@/hooks/useUserCategories", () => ({
  useUserCategories: vi.fn(),
  useCategoryVisibility: vi.fn(),
  useCreateCategory: vi.fn(),
  useUpdateCategory: vi.fn(),
  useDeleteCategory: vi.fn(),
  useToggleCategoryVisibility: vi.fn(),
}));

const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast }),
}));

import {
  useUserCategories,
  useCategoryVisibility,
  useCreateCategory,
  useUpdateCategory,
  useDeleteCategory,
  useToggleCategoryVisibility,
} from "@/hooks/useUserCategories";

const mockSystemCategory = { id: "sys-1", name: "Alimentação", isSystem: true, icon: "🍔", color: null, parentId: null, children: [] };
const mockUserCategory = { id: "usr-1", name: "Freelance", isSystem: false, icon: "💼", color: "#6366f1", parentId: null, children: [] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useUserCategories).mockReturnValue({ data: [], isLoading: false } as any);
  vi.mocked(useCategoryVisibility).mockReturnValue({ data: [] } as any);
  vi.mocked(useCreateCategory).mockReturnValue(m());
  vi.mocked(useUpdateCategory).mockReturnValue(m());
  vi.mocked(useDeleteCategory).mockReturnValue(m());
  vi.mocked(useToggleCategoryVisibility).mockReturnValue(m());
});

describe("PersonalizacaoTab", () => {
  it("renderiza sem erros", () => {
    render(<PersonalizacaoTab />);
    expect(screen.getByText("Categorias")).toBeInTheDocument();
    expect(screen.queryByText("Instituições")).not.toBeInTheDocument();
  });

  it("exibe o botão Nova categoria", () => {
    render(<PersonalizacaoTab />);
    expect(screen.getByRole("button", { name: /Nova categoria/i })).toBeInTheDocument();
  });

  it("exibe estado vazio para categorias", () => {
    render(<PersonalizacaoTab />);
    expect(screen.getByText(/Nenhuma categoria criada/i)).toBeInTheDocument();
  });

  it("exibe as categorias do sistema na lista", () => {
    vi.mocked(useUserCategories).mockReturnValue({ data: [mockSystemCategory], isLoading: false } as any);
    render(<PersonalizacaoTab />);
    expect(screen.getByText("Alimentação")).toBeInTheDocument();
  });

  it("exibe categorias do usuário na seção Minhas categorias", () => {
    vi.mocked(useUserCategories).mockReturnValue({ data: [mockUserCategory], isLoading: false } as any);
    render(<PersonalizacaoTab />);
    expect(screen.getByText("Freelance")).toBeInTheDocument();
  });

  it("clicar em Nova categoria exibe o formulário de criação", async () => {
    render(<PersonalizacaoTab />);
    await userEvent.click(screen.getByRole("button", { name: /Nova categoria/i }));
    expect(screen.getByRole("button", { name: /^Salvar$/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Nome/i)).toBeInTheDocument();
  });

  it("clicar em uma categoria do sistema exibe toggle de visibilidade", async () => {
    vi.mocked(useUserCategories).mockReturnValue({ data: [mockSystemCategory], isLoading: false } as any);
    render(<PersonalizacaoTab />);
    await userEvent.click(screen.getByText("Alimentação"));
    expect(screen.getByText(/Visível nas transações/i)).toBeInTheDocument();
  });

  it("exibe loading state enquanto carrega categorias", () => {
    vi.mocked(useUserCategories).mockReturnValue({ data: [], isLoading: true } as any);
    render(<PersonalizacaoTab />);
    expect(screen.getAllByText(/Carregando/i).length).toBeGreaterThan(0);
  });

  describe("tipo no plano (divisão da renda)", () => {
    it("categoria do sistema mostra o tipo, somente leitura", async () => {
      vi.mocked(useUserCategories).mockReturnValue({
        data: [{ ...mockSystemCategory, name: "Moradia", ruleType: "ESSENTIAL" }, { ...mockSystemCategory, id: "sys-2", name: "Outros", ruleType: null }],
        isLoading: false,
      } as any);
      render(<PersonalizacaoTab />);

      await userEvent.click(screen.getByText("Moradia"));
      expect(screen.getByText(/Tipo no plano:/)).toHaveTextContent("Tipo no plano: Essencial");

      await userEvent.click(screen.getByText("Outros"));
      expect(screen.getByText(/Tipo no plano:/)).toHaveTextContent("Tipo no plano: Sem tipo");
    });

    it("cria categoria com o tipo escolhido", async () => {
      const create = m();
      create.mutateAsync.mockResolvedValue({});
      vi.mocked(useCreateCategory).mockReturnValue(create);
      render(<PersonalizacaoTab />);

      await userEvent.click(screen.getByRole("button", { name: /Nova categoria/i }));
      await userEvent.type(screen.getByLabelText(/Nome/i), "Pets");
      await userEvent.click(screen.getByRole("combobox", { name: /Tipo no plano/i }));
      await userEvent.click(await screen.findByRole("option", { name: "Estilo de vida" }));
      await userEvent.click(screen.getByRole("button", { name: /^Salvar$/i }));

      expect(create.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ name: "Pets", ruleType: "LIFESTYLE" }));
    });

    it("editar carrega o tipo atual e permite voltar para Sem tipo", async () => {
      const update = m();
      update.mutateAsync.mockResolvedValue({});
      vi.mocked(useUpdateCategory).mockReturnValue(update);
      vi.mocked(useUserCategories).mockReturnValue({
        data: [{ ...mockUserCategory, ruleType: "FINANCIAL_GOALS" }],
        isLoading: false,
      } as any);
      render(<PersonalizacaoTab />);

      await userEvent.click(screen.getByText("Freelance"));
      const select = screen.getByRole("combobox", { name: /Tipo no plano/i });
      expect(select).toHaveTextContent("Futuro");
      await userEvent.click(select);
      await userEvent.click(await screen.findByRole("option", { name: "Sem tipo" }));
      await userEvent.click(screen.getByRole("button", { name: /^Salvar$/i }));

      expect(update.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ id: "usr-1", ruleType: null }));
    });
  });

  describe("salvar, excluir e visibilidade", () => {
    const withSub = {
      ...mockSystemCategory,
      children: [
        { id: "sys-sub", name: "Restaurante", isSystem: true, parentId: "sys-1", children: [] },
        { id: "usr-sub", name: "Marmita", isSystem: false, parentId: "sys-1", children: [] },
      ],
    };

    it("não salva sem nome", async () => {
      const create = m();
      vi.mocked(useCreateCategory).mockReturnValue(create);
      render(<PersonalizacaoTab />);

      await userEvent.click(screen.getByRole("button", { name: /Nova categoria/i }));
      await userEvent.click(screen.getByRole("button", { name: /^Salvar$/i }));

      expect(create.mutateAsync).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Informe o nome da categoria" }));
    });

    it("erro ao salvar avisa e mantém o formulário", async () => {
      const update = m();
      update.mutateAsync.mockRejectedValue(new Error("falhou"));
      vi.mocked(useUpdateCategory).mockReturnValue(update);
      vi.mocked(useUserCategories).mockReturnValue({ data: [mockUserCategory], isLoading: false } as any);
      render(<PersonalizacaoTab />);

      await userEvent.click(screen.getByText("Freelance"));
      await userEvent.click(screen.getByRole("button", { name: /^Salvar$/i }));

      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Erro ao salvar" }));
      expect(screen.getByRole("button", { name: /^Salvar$/i })).toBeInTheDocument();
    });

    it.each([
      [undefined, "Categoria removida!"],
      [new Error("Categoria em uso"), "Categoria em uso por transações existentes."],
      [new Error("Exclua ou mova as subcategorias antes de excluir esta categoria"), "Exclua ou mova as subcategorias antes de excluir esta categoria."],
      [new Error("outro"), "Erro ao remover."],
    ])("excluir (%s) mostra %s", async (failure, message) => {
      const remove = m();
      if (failure) remove.mutateAsync.mockRejectedValue(failure);
      else remove.mutateAsync.mockResolvedValue({});
      vi.mocked(useDeleteCategory).mockReturnValue(remove);
      vi.mocked(useUserCategories).mockReturnValue({ data: [mockUserCategory], isLoading: false } as any);
      render(<PersonalizacaoTab />);

      await userEvent.click(screen.getByText("Freelance"));
      const buttons = screen.getAllByRole("button");
      await userEvent.click(buttons[buttons.length - 1]);
      await userEvent.click(await screen.findByRole("button", { name: "Excluir" }));

      expect(remove.mutateAsync).toHaveBeenCalledWith("usr-1");
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: message }));
    });

    it("alterna a visibilidade de uma categoria do sistema e avisa em caso de erro", async () => {
      const toggle = m();
      toggle.mutateAsync.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("x"));
      vi.mocked(useToggleCategoryVisibility).mockReturnValue(toggle);
      vi.mocked(useCategoryVisibility).mockReturnValue({ data: [{ categoryId: "sys-1", hidden: true }] } as any);
      vi.mocked(useUserCategories).mockReturnValue({ data: [mockSystemCategory], isLoading: false } as any);
      render(<PersonalizacaoTab />);

      await userEvent.click(screen.getByText("Alimentação"));
      expect(screen.getByText(/Oculta/)).toBeInTheDocument();
      await userEvent.click(screen.getByRole("switch"));
      expect(toggle.mutateAsync).toHaveBeenCalledWith({ id: "sys-1", hidden: false });

      await userEvent.click(screen.getByRole("switch"));
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Erro ao alterar visibilidade" }));
    });

    it("mostra subcategorias do sistema e as do usuário, e cria subcategoria a partir do pai", async () => {
      vi.mocked(useUserCategories).mockReturnValue({ data: [withSub], isLoading: false } as any);
      render(<PersonalizacaoTab />);

      await userEvent.click(screen.getByText("Alimentação"));
      expect(screen.getAllByText("Restaurante").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Marmita").length).toBeGreaterThan(0);
      expect(screen.getByText("sistema")).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: /Criar subcategoria/i }));
      expect(screen.getByText("Nova categoria", { selector: "p" })).toBeInTheDocument();
    });

    it("expande a árvore e abre a subcategoria do usuário para editar", async () => {
      vi.mocked(useUserCategories).mockReturnValue({
        data: [withSub, { ...mockUserCategory, children: [{ id: "usr-child", name: "Bicos", isSystem: false, parentId: "usr-1", children: [] }] }],
        isLoading: false,
      } as any);
      const { container } = render(<PersonalizacaoTab />);

      // Os chevrons ficam dentro do botão da categoria.
      const chevrons = container.querySelectorAll("button > span > span.text-muted-foreground");
      for (const chevron of Array.from(chevrons)) await userEvent.click(chevron as HTMLElement);

      await userEvent.click(screen.getByText("Bicos"));
      expect(screen.getByLabelText(/Nome/i)).toHaveValue("Bicos");
      await userEvent.click(screen.getAllByText("Marmita")[0]);
      expect(screen.getByLabelText(/Nome/i)).toHaveValue("Marmita");
      await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
      expect(screen.getByText(/Selecione uma categoria/i)).toBeInTheDocument();
    });
  });
});
