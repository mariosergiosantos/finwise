import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/AppSidebar";
import { useAuth } from "@/hooks/useAuth";

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => mockNavigate };
});

const mockUseSidebar = vi.hoisted(() => vi.fn());

vi.mock("@/components/ui/sidebar", async () => {
  const React = await import("react");

  return {
    Sidebar: ({ children }: { children: React.ReactNode }) => <div data-testid="sidebar">{children}</div>,
    SidebarContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SidebarGroup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SidebarGroupContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SidebarGroupLabel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SidebarMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SidebarMenuItem: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SidebarMenuButton: ({
      children,
      asChild,
      isActive,
      tooltip,
      onClick,
    }: {
      children: React.ReactNode;
      asChild?: boolean;
      isActive?: boolean;
      tooltip?: string;
      onClick?: () => void;
    }) => {
      if (asChild && React.isValidElement(children)) {
        return React.cloneElement(children, {
          "data-active": String(Boolean(isActive)),
          title: tooltip,
        });
      }

      return (
        <button type="button" data-active={String(Boolean(isActive))} title={tooltip} onClick={onClick}>
          {children}
        </button>
      );
    },
    SidebarFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SidebarHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    useSidebar: mockUseSidebar,
  };
});

vi.mock("@/hooks/useAuth");

describe("AppSidebar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "user@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
  });

  it("renders expanded navigation and signs out", () => {
    const signOut = vi.fn();
    mockUseSidebar.mockReturnValue({ state: "expanded" });
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "user@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut,
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/analysis"]}>
        <AppSidebar />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Sair/i }));

    expect(screen.getByTestId("sidebar")).toBeInTheDocument();
    expect(screen.getByText("FinWise")).toBeInTheDocument();
    expect(screen.getByText("Visão geral")).toBeInTheDocument();
    // A navegação é agrupada pela intenção de uso.
    expect(screen.getByText("Dia a dia")).toBeInTheDocument();
    expect(screen.getByText("Planejar")).toBeInTheDocument();
    expect(screen.getByText("Patrimônio")).toBeInTheDocument();
    expect(container.querySelector('a[href="/chat"]')).toHaveTextContent("Assistente");
    expect(container.querySelector('a[href="/analysis"]')).toHaveAttribute("data-active", "true");
    expect(signOut).toHaveBeenCalled();
  });

  it("hides labels when collapsed", () => {
    mockUseSidebar.mockReturnValue({ state: "collapsed" });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppSidebar />
      </MemoryRouter>,
    );

    expect(screen.queryByText("FinWise")).not.toBeInTheDocument();
    expect(screen.getByLabelText("FinWise")).toBeInTheDocument();
    expect(screen.queryByText("Visão geral")).not.toBeInTheDocument();
    expect(screen.queryByText("Dia a dia")).not.toBeInTheDocument();
    expect(screen.queryByText("Sair")).not.toBeInTheDocument();
  });

  it("navigates to /settings when clicking Configurações", () => {
    mockUseSidebar.mockReturnValue({ state: "expanded" });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppSidebar />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Configurações/i }));
    expect(mockNavigate).toHaveBeenCalledWith("/settings");
  });

  it("navigates to /ajuda when clicking Ajuda", () => {
    mockUseSidebar.mockReturnValue({ state: "expanded" });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppSidebar />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Ajuda/i }));
    expect(mockNavigate).toHaveBeenCalledWith("/ajuda");
  });
});
