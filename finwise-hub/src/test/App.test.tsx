import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "@/App";
import { useAuth } from "@/hooks/useAuth";

vi.mock("@/components/ui/sonner", () => ({
  Toaster: () => <div data-testid="sonner" />,
}));

vi.mock("@/components/ui/toaster", () => ({
  Toaster: () => <div data-testid="toaster" />,
}));

vi.mock("@/components/ui/tooltip", () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/hooks/useAuth", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: vi.fn(),
}));

vi.mock("@/pages/Dashboard", () => ({
  default: () => <div>Dashboard page</div>,
}));

vi.mock("@/pages/Transactions", () => ({
  default: () => <div>Transactions page</div>,
}));

vi.mock("@/pages/ImportInbox", () => ({
  default: () => <div>Import page</div>,
}));

vi.mock("@/pages/Analysis", () => ({
  default: () => <div>Analysis page</div>,
}));

vi.mock("@/pages/Budgets", () => ({
  default: () => <div>Budgets page</div>,
}));

vi.mock("@/pages/Auth", () => ({
  default: () => <div>Auth page</div>,
}));

vi.mock("@/pages/ForgotPassword", () => ({
  default: () => <div>Forgot password page</div>,
}));

vi.mock("@/pages/Investments", () => ({
  default: () => <div>Investments page</div>,
}));

vi.mock("@/pages/Financings", () => ({
  default: () => <div>Financings page</div>,
}));

vi.mock("@/pages/Settings", () => ({
  default: () => <div>Settings page</div>,
}));

vi.mock("@/pages/Help", () => ({
  default: () => <div>Help page</div>,
}));

vi.mock("@/pages/NotFound", () => ({
  default: () => <div>NotFound page</div>,
}));

describe("App routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, "", "/");
  });

  it("shows the loading state inside protected routes", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: true,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(<App />);

    expect(screen.getByText("Carregando...")).toBeInTheDocument();
  });

  it("redirects unauthenticated users to auth", async () => {
    window.history.pushState({}, "", "/transactions");
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(<App />);

    expect(await screen.findByText("Auth page")).toBeInTheDocument();
  });

  it("renders protected routes for authenticated users", async () => {
    window.history.pushState({}, "", "/analysis");
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "user@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(<App />);

    expect(await screen.findByText("Analysis page")).toBeInTheDocument();
  });

  it("renders the help page on /ajuda for authenticated users", async () => {
    window.history.pushState({}, "", "/ajuda");
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "user@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(<App />);

    expect(await screen.findByText("Help page")).toBeInTheDocument();
  });

  it("renders the dashboard on /dashboard for authenticated users", async () => {
    window.history.pushState({}, "", "/dashboard");
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "user@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(<App />);

    expect(await screen.findByText("Dashboard page")).toBeInTheDocument();
  });

  it("redirects unauthenticated users from /dashboard to auth", async () => {
    window.history.pushState({}, "", "/dashboard");
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(<App />);

    expect(await screen.findByText("Auth page")).toBeInTheDocument();
  });

  it("renders the auth route directly", async () => {
    window.history.pushState({}, "", "/auth");
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(<App />);

    expect(await screen.findByText("Auth page")).toBeInTheDocument();
  });

  it("renders the public password recovery route", async () => {
    window.history.pushState({}, "", "/esqueci-senha");
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(<App />);

    expect(await screen.findByText("Forgot password page")).toBeInTheDocument();
  });

  it("renders the not-found route", async () => {
    window.history.pushState({}, "", "/unknown");
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "user@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    render(<App />);

    expect(await screen.findByText("NotFound page")).toBeInTheDocument();
  });
});
