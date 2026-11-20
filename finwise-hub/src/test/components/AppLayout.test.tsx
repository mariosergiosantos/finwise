import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppLayout } from "@/components/AppLayout";
import { useAuth } from "@/hooks/useAuth";
import { ValuesVisibilityProvider } from "@/hooks/useValuesVisibility";

vi.mock("@/components/AppSidebar", () => ({
  AppSidebar: () => <div data-testid="app-sidebar" />,
}));

vi.mock("@/components/ui/sidebar", () => ({
  SidebarProvider: ({ children }: { children: React.ReactNode }) => <div data-testid="sidebar-provider">{children}</div>,
  SidebarTrigger: () => <button type="button">menu</button>,
}));

vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>{children}</button>
  ),
  DropdownMenuSeparator: () => <hr />,
}));

vi.mock("@/hooks/useAuth");

describe("AppLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders header, subtitle, initials, and children", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "test@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppLayout title="Painel" subtitle="Resumo mensal">
          <div>Conteudo</div>
        </AppLayout>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("sidebar-provider")).toBeInTheDocument();
    expect(screen.getByTestId("app-sidebar")).toBeInTheDocument();
    expect(screen.getByText("Painel")).toBeInTheDocument();
    expect(screen.getByText("Resumo mensal")).toBeInTheDocument();
    expect(screen.getByText("Conteudo")).toBeInTheDocument();
    expect(screen.getByText("TE")).toBeInTheDocument();
  });

  it("falls back to unknown initials when there is no email", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppLayout title="Painel">
          <div>Conteudo</div>
        </AppLayout>
      </MemoryRouter>,
    );

    expect(screen.getByText("??")).toBeInTheDocument();
    expect(screen.queryByText("Resumo mensal")).not.toBeInTheDocument();
  });

  it("shows avatar image when avatarUrl is set", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "test@test.com", profile: { avatarUrl: "data:image/png;base64,abc", displayName: "Teste" } },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AppLayout title="Painel">
          <div>Conteudo</div>
        </AppLayout>
      </MemoryRouter>,
    );

    const avatar = screen.getByAltText("Avatar");
    expect(avatar).toBeInTheDocument();
    expect(avatar).toHaveAttribute("src", "data:image/png;base64,abc");
  });

  it("alterna o modo de ocultar valores financeiros pelo botão do header", () => {
    localStorage.clear();
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "test@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(
      <ValuesVisibilityProvider>
        <MemoryRouter>
          <AppLayout title="Painel">
            <div>Conteudo</div>
          </AppLayout>
        </MemoryRouter>
      </ValuesVisibilityProvider>,
    );

    const hide = screen.getByRole("button", { name: "Ocultar valores financeiros" });
    expect(hide).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(hide);

    const show = screen.getByRole("button", { name: "Mostrar valores financeiros" });
    expect(show).toHaveAttribute("aria-pressed", "true");
  });
});

vi.mock("@/components/transactions/NewTransactionDialog", () => ({
  NewTransactionDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) =>
    open ? <div data-testid="new-transaction-dialog"><button onClick={onClose}>fechar-dialogo</button></div> : null,
}));

describe("AppLayout — nova transação em qualquer tela", () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({ user: { id: "u1", email: "t@t.com" }, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  });

  const renderLayout = () =>
    render(
      <MemoryRouter>
        <AppLayout title="Painel"><div>Conteudo</div></AppLayout>
      </MemoryRouter>,
    );

  // Antes, lançar um gasto exigia ir a Transações e abrir o formulário: vários cliques para o gesto mais frequente do app.
  it("tem o botão 'Nova transação' no cabeçalho, que abre o formulário sem sair da tela", () => {
    renderLayout();
    expect(screen.queryByTestId("new-transaction-dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /nova transação/i }));

    expect(screen.getByTestId("new-transaction-dialog")).toBeInTheDocument();
    expect(screen.getByText("Conteudo")).toBeInTheDocument();
  });

  it("fechar o formulário volta à tela", () => {
    renderLayout();
    fireEvent.click(screen.getByRole("button", { name: /nova transação/i }));

    fireEvent.click(screen.getByRole("button", { name: "fechar-dialogo" }));

    expect(screen.queryByTestId("new-transaction-dialog")).toBeNull();
  });
});
