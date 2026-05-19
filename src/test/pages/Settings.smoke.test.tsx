import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useUpdateProfile, useChangePassword, useUploadAvatar } from "@/hooks/useProfile";
import Settings from "@/pages/Settings";

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "system", setTheme: vi.fn() }),
}));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));

vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useProfile");
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);
const mockUser = { id: "u1", email: "usuario@test.com", profile: { displayName: "Usuário Teste", avatarUrl: null } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: mockUser,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  });
  vi.mocked(useUpdateProfile).mockReturnValue(m());
  vi.mocked(useChangePassword).mockReturnValue(m());
  vi.mocked(useUploadAvatar).mockReturnValue(m());
});

describe("Settings page — smoke tests", () => {
  it("renderiza sem erros", () => {
    render(<MemoryRouter><Settings /></MemoryRouter>);
    expect(screen.getByTestId("layout")).toBeInTheDocument();
  });

  it("exibe a aba Perfil por padrão", () => {
    render(<MemoryRouter><Settings /></MemoryRouter>);
    expect(screen.getByRole("tab", { name: /Perfil/i })).toBeInTheDocument();
  });

  it("exibe a aba Segurança", () => {
    render(<MemoryRouter><Settings /></MemoryRouter>);
    expect(screen.getByRole("tab", { name: /Segurança/i })).toBeInTheDocument();
  });

  it("exibe o e-mail do usuário no campo somente leitura", () => {
    render(<MemoryRouter><Settings /></MemoryRouter>);
    const emailInput = screen.getByDisplayValue("usuario@test.com");
    expect(emailInput).toBeInTheDocument();
    expect(emailInput).toHaveAttribute("readonly");
  });

  it("exibe o nome de exibição preenchido", () => {
    render(<MemoryRouter><Settings /></MemoryRouter>);
    expect(screen.getByDisplayValue("Usuário Teste")).toBeInTheDocument();
  });

  it("exibe o botão Salvar perfil", () => {
    render(<MemoryRouter><Settings /></MemoryRouter>);
    expect(screen.getByRole("button", { name: /Salvar perfil/i })).toBeInTheDocument();
  });

  it("exibe a aba Aparência", () => {
    render(<MemoryRouter><Settings /></MemoryRouter>);
    expect(screen.getByRole("tab", { name: /Aparência/i })).toBeInTheDocument();
  });

  it("exibe a aba Personalização", () => {
    render(<MemoryRouter><Settings /></MemoryRouter>);
    expect(screen.getByRole("tab", { name: /Personalização/i })).toBeInTheDocument();
  });
});
