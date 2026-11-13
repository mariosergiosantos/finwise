import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Suspense } from "react";
import { useAuth } from "@/hooks/useAuth";
import { HomeRoute } from "@/components/HomeRoute";

vi.mock("@/hooks/useAuth");
vi.mock("@/pages/LandingPage", () => ({ default: () => <div>Landing</div> }));

function renderHome() {
  return render(
    <Suspense fallback={null}>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    </Suspense>
  );
}

const baseAuth = { signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() };

describe("HomeRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("mostra a landing page para visitante", async () => {
    vi.mocked(useAuth).mockReturnValue({ ...baseAuth, user: null, loading: false });
    renderHome();
    expect(await screen.findByText("Landing")).toBeInTheDocument();
  });

  it("redireciona o usuário autenticado para /dashboard", async () => {
    vi.mocked(useAuth).mockReturnValue({
      ...baseAuth,
      user: { id: "u1" },
      loading: false,
    } as ReturnType<typeof useAuth>);
    renderHome();
    expect(await screen.findByText("Dashboard")).toBeInTheDocument();
  });

  it("mantém a landing enquanto a sessão é verificada, sem indício de login", async () => {
    // Mesmo conteúdo da home pré-renderizada: quem chega por um buscador não vê troca.
    vi.mocked(useAuth).mockReturnValue({ ...baseAuth, user: null, loading: true });
    renderHome();
    expect(await screen.findByText("Landing")).toBeInTheDocument();
    expect(screen.queryByText("Carregando...")).not.toBeInTheDocument();
  });

  it("mostra carregando enquanto a sessão é verificada, com indício de login", () => {
    localStorage.setItem("finwise-session-hint", "1");
    vi.mocked(useAuth).mockReturnValue({ ...baseAuth, user: null, loading: true });
    renderHome();
    expect(screen.getByText("Carregando...")).toBeInTheDocument();
  });
});
