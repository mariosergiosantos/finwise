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
