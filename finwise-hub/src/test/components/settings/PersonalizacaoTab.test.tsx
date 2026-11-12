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

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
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
});
