import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import ForgotPassword from "@/pages/ForgotPassword";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { post: vi.fn() } };
});

const mockToast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mockToast }) }));

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mockNavigate };
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ForgotPassword />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function requestCode(email = "maria@test.com") {
  await userEvent.type(screen.getByLabelText(/e-mail/i), email);
  await userEvent.click(screen.getByRole("button", { name: /enviar código/i }));
}

async function fillReset(code = "123456", password = "Nova1234", confirm = password) {
  await userEvent.type(await screen.findByLabelText(/código/i), code);
  await userEvent.type(screen.getByLabelText(/^nova senha/i), password);
  await userEvent.type(screen.getByLabelText(/confirmar nova senha/i), confirm);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ForgotPassword page", () => {
  it("asks for the e-mail first and links back to login", () => {
    renderPage();
    expect(screen.getByText("Recuperar senha")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /voltar ao login/i })).toHaveAttribute("href", "/auth");
  });

  it("requests the code and moves to the reset step with resend disabled for 60 s", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 });
    renderPage();

    await requestCode();

    expect(api.post).toHaveBeenCalledWith("/auth/forgot-password", { email: "maria@test.com" });
    expect(await screen.findByText("Redefinir senha", { selector: "h3, div" })).toBeInTheDocument();
    expect(screen.getByText("maria@test.com")).toBeInTheDocument();
    const resend = screen.getByRole("button", { name: /reenviar código em 1:00/i });
    expect(resend).toBeDisabled();
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Verifique seu e-mail" }));
  });

  it("enables resend once the wait is over and sends a new code to the same e-mail", async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce({ message: "ok", resendAvailableIn: 0 })
      .mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 });
    renderPage();

    await requestCode();
    const resend = await screen.findByRole("button", { name: /^reenviar código$/i });
    expect(resend).toBeEnabled();

    await userEvent.click(resend);

    expect(api.post).toHaveBeenNthCalledWith(2, "/auth/forgot-password", { email: "maria@test.com" });
    expect(await screen.findByRole("button", { name: /reenviar código em 1:00/i })).toBeDisabled();
  });

  it("shows the hourly limit message when 5 codes were already sent", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(
      new ApiError("Limite", 429, { reason: "hourly_limit", retryAfter: 1500 }),
    );
    renderPage();

    await requestCode();

    expect(await screen.findByRole("alert")).toHaveTextContent("Limite de 5 códigos por hora atingido. Tente novamente em 25 min.");
    expect(screen.getByRole("button", { name: /reenviar código em 25:00/i })).toBeDisabled();
  });

  it("respects a cooldown returned by the backend without showing the hourly message", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new ApiError("Aguarde", 429, { reason: "cooldown", retryAfter: 40 }));
    renderPage();

    await requestCode();

    expect(await screen.findByRole("button", { name: /reenviar código em 0:40/i })).toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an error toast when sending fails for another reason", async () => {
    vi.mocked(api.post).mockRejectedValueOnce(new Error("Falha de rede"));
    renderPage();

    await requestCode();

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ description: "Falha de rede", variant: "destructive" })),
    );
    expect(screen.getByText("Recuperar senha")).toBeInTheDocument();
  });

  it("resets the password with the code and redirects to login", async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 })
      .mockResolvedValueOnce({});
    renderPage();

    await requestCode();
    await fillReset("123456");
    await userEvent.click(screen.getByRole("button", { name: /^redefinir senha$/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenLastCalledWith("/auth/reset-password", {
        email: "maria@test.com",
        code: "123456",
        newPassword: "Nova1234",
      }),
    );
    expect(mockNavigate).toHaveBeenCalledWith("/auth");
  });

  it("accepts only digits in the 6-box code and keeps submit disabled until it is complete", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 });
    renderPage();

    await requestCode();
    const codeInput = await screen.findByLabelText(/código/i);
    await userEvent.type(codeInput, "ab12");

    expect(codeInput).toHaveValue("12");
    expect(screen.getByRole("button", { name: /^redefinir senha$/i })).toBeDisabled();

    await userEvent.type(codeInput, "3456");
    expect(codeInput).toHaveValue("123456");
    expect(screen.getByRole("button", { name: /^redefinir senha$/i })).toBeEnabled();
  });

  it("blocks submission when the passwords do not match", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 });
    renderPage();

    await requestCode();
    await fillReset("123456", "Nova1234", "Outra1234");
    await userEvent.click(screen.getByRole("button", { name: /^redefinir senha$/i }));

    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: "As senhas não coincidem" }));
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it("shows the backend error for an invalid or expired code", async () => {
    vi.mocked(api.post)
      .mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 })
      .mockRejectedValueOnce(new ApiError("Codigo invalido ou expirado.", 400, {}));
    renderPage();

    await requestCode();
    await fillReset();
    await userEvent.click(screen.getByRole("button", { name: /^redefinir senha$/i }));

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ description: "Codigo invalido ou expirado." })),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("lets the user go back and change the e-mail", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 });
    renderPage();

    await requestCode();
    await userEvent.click(await screen.findByRole("button", { name: /alterar e-mail/i }));

    expect(screen.getByText("Recuperar senha")).toBeInTheDocument();
    expect(screen.getByLabelText(/e-mail/i)).toHaveValue("maria@test.com");
  });
});
