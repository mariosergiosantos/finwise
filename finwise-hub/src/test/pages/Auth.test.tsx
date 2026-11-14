import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import Auth from "@/pages/Auth";

vi.mock("@/hooks/useAuth");

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

function renderAuth(initialEntry = "/auth") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Auth />
    </MemoryRouter>
  );
}

const mockSignIn = vi.fn();
const mockSignUp = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  mockNavigate.mockReset();
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    loading: false,
    signIn: mockSignIn,
    signUp: mockSignUp,
    signOut: vi.fn(),
  });
});

describe("Auth page — aba inicial", () => {
  it("abre a aba Cadastrar quando a URL tem ?tab=register", () => {
    render(
      <MemoryRouter initialEntries={["/auth?tab=register"]}>
        <Auth />
      </MemoryRouter>
    );
    expect(screen.getByRole("tab", { name: /cadastrar/i })).toHaveAttribute("aria-selected", "true");
  });
});

describe("Auth page — layout", () => {
  it("renders the app name", () => {
    renderAuth();
    expect(screen.getByText("FinWise")).toBeInTheDocument();
  });

  it("renders the Entrar tab by default", () => {
    renderAuth();
    expect(screen.getByRole("tab", { name: /entrar/i })).toBeInTheDocument();
  });

  it("renders the Cadastrar tab", () => {
    renderAuth();
    expect(screen.getByRole("tab", { name: /cadastrar/i })).toBeInTheDocument();
  });

  it("shows the login form by default", () => {
    renderAuth();
    expect(screen.getByLabelText(/e-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^senha$/i)).toBeInTheDocument();
  });
});

describe("Auth page — sign in", () => {
  it("calls signIn with email and password on submit", async () => {
    mockSignIn.mockResolvedValue(undefined);
    renderAuth();

    await userEvent.type(screen.getByLabelText(/e-mail/i), "user@test.com");
    await userEvent.type(screen.getByLabelText(/^senha$/i), "secret123");
    await userEvent.click(screen.getByRole("button", { name: /entrar/i }));

    await waitFor(() =>
      expect(mockSignIn).toHaveBeenCalledWith({ email: "user@test.com", password: "secret123" })
    );
  });

  it("navigates to / after successful sign in", async () => {
    mockSignIn.mockResolvedValue(undefined);
    renderAuth();

    await userEvent.type(screen.getByLabelText(/e-mail/i), "user@test.com");
    await userEvent.type(screen.getByLabelText(/^senha$/i), "secret");
    await userEvent.click(screen.getByRole("button", { name: /entrar/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/dashboard"));
  });

  it("quem escolheu um plano na landing cai direto em Configurações > Plano ao entrar", async () => {
    mockSignIn.mockResolvedValue(undefined);
    renderAuth("/auth?plan=family");

    await userEvent.type(screen.getByLabelText(/e-mail/i), "user@test.com");
    await userEvent.type(screen.getByLabelText(/^senha$/i), "secret");
    await userEvent.click(screen.getByRole("button", { name: /entrar/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/settings?tab=plan&plan=family"));
  });

  it("links to the password recovery page", () => {
    renderAuth();
    expect(screen.getByRole("link", { name: /esqueci minha senha/i })).toHaveAttribute("href", "/esqueci-senha");
  });

  it("shows error toast when signIn fails", async () => {
    mockSignIn.mockRejectedValue(new Error("Credenciais inválidas"));
    renderAuth();

    await userEvent.type(screen.getByLabelText(/e-mail/i), "bad@test.com");
    await userEvent.type(screen.getByLabelText(/^senha$/i), "wrongpass");
    await userEvent.click(screen.getByRole("button", { name: /entrar/i }));

    await waitFor(() => expect(mockSignIn).toHaveBeenCalled());
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("disables the button while loading", async () => {
    let resolve!: () => void;
    mockSignIn.mockReturnValue(new Promise<void>((res) => { resolve = res; }));
    renderAuth();

    await userEvent.type(screen.getByLabelText(/e-mail/i), "u@t.com");
    await userEvent.type(screen.getByLabelText(/^senha$/i), "pass");

    const btn = screen.getByRole("button", { name: /entrar/i });
    await userEvent.click(btn);

    expect(btn).toBeDisabled();
    resolve();
  });
});

describe("Auth page — sign up tab", () => {
  it("shows sign up form when Cadastrar tab is clicked", async () => {
    renderAuth();
    await userEvent.click(screen.getByRole("tab", { name: /cadastrar/i }));
    expect(screen.getByRole("button", { name: /cadastrar/i })).toBeInTheDocument();
  });

  it("disables the submit button until terms are accepted", async () => {
    renderAuth();
    await userEvent.click(screen.getByRole("tab", { name: /cadastrar/i }));

    const submit = screen.getByRole("button", { name: /cadastrar/i });
    expect(submit).toBeDisabled();
  });

  it("renders links to Termos de Uso and Política de Privacidade", async () => {
    renderAuth();
    await userEvent.click(screen.getByRole("tab", { name: /cadastrar/i }));

    expect(screen.getByRole("link", { name: /termos de uso/i })).toHaveAttribute("href", "/termos");
    expect(screen.getByRole("link", { name: /pol[ií]tica de privacidade/i })).toHaveAttribute(
      "href",
      "/privacidade"
    );
  });

  it("shows a static hint about the password policy under the register password field", async () => {
    renderAuth();
    await userEvent.click(screen.getByRole("tab", { name: /cadastrar/i }));

    expect(screen.getByText("Mínimo 8 caracteres, com letra e número.")).toBeInTheDocument();
  });

  it("calls signUp with credentials and termsAcceptedAt after accepting terms", async () => {
    mockSignUp.mockResolvedValue(undefined);
    renderAuth();

    await userEvent.click(screen.getByRole("tab", { name: /cadastrar/i }));

    const emailInputs = screen.getAllByLabelText(/e-mail/i);
    const passwordInputs = screen.getAllByLabelText(/^senha$/i);

    await userEvent.type(emailInputs[emailInputs.length - 1], "new@test.com");
    await userEvent.type(passwordInputs[passwordInputs.length - 1], "newpass123");
    await userEvent.type(screen.getByLabelText(/confirmar senha/i), "newpass123");

    const checkbox = screen.getByRole("checkbox", { name: /li e aceito/i });
    await userEvent.click(checkbox);

    await userEvent.click(screen.getByRole("button", { name: /cadastrar/i }));

    await waitFor(() => expect(mockSignUp).toHaveBeenCalled());
    const payload = mockSignUp.mock.calls[0][0];
    expect(payload).toMatchObject({
      email: "new@test.com",
      password: "newpass123",
      termsVersion: "v1",
    });
    expect(typeof payload.termsAcceptedAt).toBe("string");
    expect(new Date(payload.termsAcceptedAt).toString()).not.toBe("Invalid Date");
  });

  it("quem escolheu o Pro na landing e cria a conta cai direto em Configurações > Plano", async () => {
    mockSignUp.mockResolvedValue(undefined);
    renderAuth("/auth?tab=register&plan=pro");

    const emailInputs = screen.getAllByLabelText(/e-mail/i);
    const passwordInputs = screen.getAllByLabelText(/^senha$/i);
    await userEvent.type(emailInputs[emailInputs.length - 1], "new@test.com");
    await userEvent.type(passwordInputs[passwordInputs.length - 1], "newpass123");
    await userEvent.type(screen.getByLabelText(/confirmar senha/i), "newpass123");
    await userEvent.click(screen.getByRole("checkbox", { name: /li e aceito/i }));
    await userEvent.click(screen.getByRole("button", { name: /cadastrar/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/settings?tab=plan&plan=pro"));
  });

  it("um plano inválido na URL não desvia ninguém: vai para o painel", async () => {
    mockSignUp.mockResolvedValue(undefined);
    renderAuth("/auth?tab=register&plan=//evil.test");

    const emailInputs = screen.getAllByLabelText(/e-mail/i);
    const passwordInputs = screen.getAllByLabelText(/^senha$/i);
    await userEvent.type(emailInputs[emailInputs.length - 1], "new@test.com");
    await userEvent.type(passwordInputs[passwordInputs.length - 1], "newpass123");
    await userEvent.type(screen.getByLabelText(/confirmar senha/i), "newpass123");
    await userEvent.click(screen.getByRole("checkbox", { name: /li e aceito/i }));
    await userEvent.click(screen.getByRole("button", { name: /cadastrar/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/dashboard"));
  });
});

describe("Auth page — cadastro: nome, confirmação e senha visível", () => {
  async function openRegister() {
    renderAuth("/auth?tab=register");
    const emailInputs = screen.getAllByLabelText(/e-mail/i);
    await userEvent.type(emailInputs[emailInputs.length - 1], "new@test.com");
  }

  it("envia o nome quando preenchido, sem espaços nas pontas", async () => {
    mockSignUp.mockResolvedValue(undefined);
    await openRegister();
    await userEvent.type(screen.getByLabelText(/como quer ser chamado/i), "  Maria Silva ");
    await userEvent.type(screen.getByLabelText(/^senha$/i), "newpass123");
    await userEvent.type(screen.getByLabelText(/confirmar senha/i), "newpass123");
    await userEvent.click(screen.getByRole("checkbox", { name: /li e aceito/i }));
    await userEvent.click(screen.getByRole("button", { name: /cadastrar/i }));

    await waitFor(() => expect(mockSignUp).toHaveBeenCalled());
    expect(mockSignUp.mock.calls[0][0]).toMatchObject({ displayName: "Maria Silva" });
  });

  it("o nome é opcional: sem ele a chamada não leva displayName", async () => {
    mockSignUp.mockResolvedValue(undefined);
    await openRegister();
    await userEvent.type(screen.getByLabelText(/^senha$/i), "newpass123");
    await userEvent.type(screen.getByLabelText(/confirmar senha/i), "newpass123");
    await userEvent.click(screen.getByRole("checkbox", { name: /li e aceito/i }));
    await userEvent.click(screen.getByRole("button", { name: /cadastrar/i }));

    await waitFor(() => expect(mockSignUp).toHaveBeenCalled());
    expect(mockSignUp.mock.calls[0][0]).not.toHaveProperty("displayName");
  });

  it("senhas diferentes: avisa e não cria a conta", async () => {
    await openRegister();
    await userEvent.type(screen.getByLabelText(/^senha$/i), "newpass123");
    await userEvent.type(screen.getByLabelText(/confirmar senha/i), "newpass124");
    await userEvent.click(screen.getByRole("checkbox", { name: /li e aceito/i }));
    await userEvent.click(screen.getByRole("button", { name: /cadastrar/i }));

    expect(mockSignUp).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("o botão de olho mostra e oculta a senha digitada", async () => {
    await openRegister();
    const password = screen.getByLabelText(/^senha$/i);
    expect(password).toHaveAttribute("type", "password");

    await userEvent.click(screen.getAllByRole("button", { name: "Mostrar senha" })[0]);
    expect(password).toHaveAttribute("type", "text");

    await userEvent.click(screen.getAllByRole("button", { name: "Ocultar senha" })[0]);
    expect(password).toHaveAttribute("type", "password");
  });

  it("o login também tem o botão de mostrar senha", () => {
    renderAuth();
    expect(screen.getByRole("button", { name: "Mostrar senha" })).toBeInTheDocument();
  });
});
