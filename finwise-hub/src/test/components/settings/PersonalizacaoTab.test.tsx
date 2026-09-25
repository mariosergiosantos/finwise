import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { PersonalizacaoTab } from "@/components/settings/PersonalizacaoTab";
import { ApiError } from "@/lib/api";

const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

vi.mock("@/hooks/useUserCategories", () => ({
  useUserCategories: vi.fn(),
  useCategoryVisibility: vi.fn(),
  useCreateCategory: vi.fn(),
  useUpdateCategory: vi.fn(),
  useDeleteCategory: vi.fn(),
  useToggleCategoryVisibility: vi.fn(),
}));

vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: vi.fn(),
  useCreateInstitution: vi.fn(),
  useUpdateInstitution: vi.fn(),
  useDeleteInstitution: vi.fn(),
  useCreateProduct: vi.fn(),
  useUpdateProduct: vi.fn(),
  useDeleteProduct: vi.fn(),
  INSTITUTION_TYPE_LABELS: {
    bank: "Banco",
    broker: "Corretora",
    credit_card: "Cartão de crédito",
    insurance: "Seguradora",
    other: "Outro",
  },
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

import {
  useInstitutions,
  useCreateInstitution,
  useUpdateInstitution,
  useDeleteInstitution,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
} from "@/hooks/useInstitutions";

const mockSystemCategory = { id: "sys-1", name: "Alimentação", isSystem: true, icon: "🍔", color: null, parentId: null, children: [] };
const mockUserCategory = { id: "usr-1", name: "Freelance", isSystem: false, icon: "💼", color: "#6366f1", parentId: null, children: [] };
const mockInstitution = { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1", products: [] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useUserCategories).mockReturnValue({ data: [], isLoading: false } as any);
  vi.mocked(useCategoryVisibility).mockReturnValue({ data: [] } as any);
  vi.mocked(useInstitutions).mockReturnValue({ data: [], isLoading: false } as any);
  vi.mocked(useCreateCategory).mockReturnValue(m());
  vi.mocked(useUpdateCategory).mockReturnValue(m());
  vi.mocked(useDeleteCategory).mockReturnValue(m());
  vi.mocked(useToggleCategoryVisibility).mockReturnValue(m());
  vi.mocked(useCreateInstitution).mockReturnValue(m());
  vi.mocked(useUpdateInstitution).mockReturnValue(m());
  vi.mocked(useDeleteInstitution).mockReturnValue(m());
  vi.mocked(useCreateProduct).mockReturnValue(m());
  vi.mocked(useUpdateProduct).mockReturnValue(m());
  vi.mocked(useDeleteProduct).mockReturnValue(m());
});

describe("PersonalizacaoTab", () => {
  it("renderiza sem erros", () => {
    render(<PersonalizacaoTab />);
    expect(screen.getByText("Categorias")).toBeInTheDocument();
    expect(screen.getByText("Instituições")).toBeInTheDocument();
  });

  it("exibe o botão Nova categoria", () => {
    render(<PersonalizacaoTab />);
    expect(screen.getByRole("button", { name: /Nova categoria/i })).toBeInTheDocument();
  });

  it("exibe o botão Nova instituição", () => {
    render(<PersonalizacaoTab />);
    expect(screen.getByRole("button", { name: /Nova instituição/i })).toBeInTheDocument();
  });

  it("exibe estado vazio para categorias", () => {
    render(<PersonalizacaoTab />);
    expect(screen.getByText(/Nenhuma categoria criada/i)).toBeInTheDocument();
  });

  it("exibe estado vazio para instituições", () => {
    render(<PersonalizacaoTab />);
    expect(screen.getByText(/Nenhuma instituição cadastrada/i)).toBeInTheDocument();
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

  it("exibe a instituição na lista", () => {
    vi.mocked(useInstitutions).mockReturnValue({ data: [mockInstitution], isLoading: false } as any);
    render(<PersonalizacaoTab />);
    expect(screen.getByText("Nubank")).toBeInTheDocument();
  });

  it("clicar em Nova categoria exibe o formulário de criação", async () => {
    render(<PersonalizacaoTab />);
    await userEvent.click(screen.getByRole("button", { name: /Nova categoria/i }));
    expect(screen.getByRole("button", { name: /^Salvar$/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Nome/i)).toBeInTheDocument();
  });

  it("clicar em Nova instituição exibe o formulário de criação", async () => {
    render(<PersonalizacaoTab />);
    await userEvent.click(screen.getByRole("button", { name: /Nova instituição/i }));
    expect(screen.getByLabelText(/Sigla/i)).toBeInTheDocument();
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

  it("mostra o convite de upgrade no lugar das instituições quando o plano não inclui patrimônio (402)", () => {
    vi.mocked(useInstitutions).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new ApiError("Esta funcionalidade requer um plano superior.", 402, { featureKey: "wealth_management" }),
    } as any);

    render(<MemoryRouter><PersonalizacaoTab /></MemoryRouter>);

    expect(screen.getByText(/instituições disponíveis nos planos pagos/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /ver planos e fazer upgrade/i })).toHaveAttribute("href", "/settings?tab=plan");
    expect(screen.queryByRole("button", { name: /Nova instituição/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Nova categoria/i })).toBeInTheDocument();
  });
});
