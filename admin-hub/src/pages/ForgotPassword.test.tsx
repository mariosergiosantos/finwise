import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { renderWithProviders } from "@/test/test-utils";
import ForgotPasswordPage from "./ForgotPassword";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { post: vi.fn() } };
});

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mockNavigate };
});

const post = vi.mocked(api.post);

async function requestCode(user: ReturnType<typeof userEvent.setup>, email = "ana@finwise.test") {
  await user.type(screen.getByLabelText("E-mail"), email);
  await user.click(screen.getByRole("button", { name: "Enviar código" }));
}

async function fillReset(user: ReturnType<typeof userEvent.setup>, code = "123456", password = "NovaSenha1", confirm = password) {
  await user.type(await screen.findByLabelText("Código"), code);
  await user.type(screen.getByLabelText("Nova senha"), password);
  await user.type(screen.getByLabelText("Confirmar nova senha"), confirm);
}

beforeEach(() => vi.clearAllMocks());

describe("ForgotPasswordPage", () => {
  it("validates the e-mail before requesting a code", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordPage />);

    await user.click(screen.getByRole("button", { name: "Enviar código" }));

    expect(await screen.findByText("E-mail inválido")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Voltar ao login" })).toHaveAttribute("href", "/login");
  });

  it("requests the code and disables resend for 60 seconds", async () => {
    const user = userEvent.setup();
    post.mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 });
    renderWithProviders(<ForgotPasswordPage />);

    await requestCode(user);

    expect(post).toHaveBeenCalledWith("/admin/auth/forgot-password", { email: "ana@finwise.test" });
    expect(await screen.findByText("ana@finwise.test")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reenviar código em 1:00" })).toBeDisabled();
    expect(toast.success).toHaveBeenCalled();
  });

  it("resends to the same e-mail once the wait is over", async () => {
    const user = userEvent.setup();
    post
      .mockResolvedValueOnce({ message: "ok", resendAvailableIn: 0 })
      .mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 });
    renderWithProviders(<ForgotPasswordPage />);

    await requestCode(user);
    const resend = await screen.findByRole("button", { name: "Reenviar código" });
    expect(resend).toBeEnabled();
    await user.click(resend);

    expect(post).toHaveBeenNthCalledWith(2, "/admin/auth/forgot-password", { email: "ana@finwise.test" });
    expect(await screen.findByRole("button", { name: "Reenviar código em 1:00" })).toBeDisabled();
  });

  it("shows the hourly limit when 5 codes were already sent", async () => {
    const user = userEvent.setup();
    post.mockRejectedValueOnce(new ApiError("Limite", 429, { reason: "hourly_limit", retryAfter: 600 }));
    renderWithProviders(<ForgotPasswordPage />);

    await requestCode(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Limite de 5 códigos por hora atingido. Tente novamente em 10 min.");
    expect(screen.getByRole("button", { name: "Reenviar código em 10:00" })).toBeDisabled();
  });

  it("shows an error toast when sending fails for another reason", async () => {
    const user = userEvent.setup();
    post.mockRejectedValueOnce(new Error("Falha de rede"));
    renderWithProviders(<ForgotPasswordPage />);

    await requestCode(user);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Falha de rede"));
    expect(screen.getByRole("button", { name: "Enviar código" })).toBeInTheDocument();
  });

  it("validates code and password confirmation", async () => {
    const user = userEvent.setup();
    post.mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 });
    renderWithProviders(<ForgotPasswordPage />);

    await requestCode(user);
    await fillReset(user, "12", "curta", "outra");
    await user.click(screen.getByRole("button", { name: "Redefinir senha" }));

    expect(await screen.findByText("O código deve ter 6 dígitos")).toBeInTheDocument();
    expect(screen.getByText("Senha deve ter no mínimo 8 caracteres")).toBeInTheDocument();
    expect(screen.getByText("As senhas não coincidem")).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("accepts only digits in the 6-box code", async () => {
    const user = userEvent.setup();
    post.mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 });
    renderWithProviders(<ForgotPasswordPage />);

    await requestCode(user);
    const codeInput = await screen.findByLabelText("Código");
    await user.type(codeInput, "x9y87");

    expect(codeInput).toHaveValue("987");
  });

  it("resets the password and redirects to login", async () => {
    const user = userEvent.setup();
    post.mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 }).mockResolvedValueOnce({});
    renderWithProviders(<ForgotPasswordPage />);

    await requestCode(user);
    await fillReset(user);
    await user.click(screen.getByRole("button", { name: "Redefinir senha" }));

    await waitFor(() =>
      expect(post).toHaveBeenLastCalledWith("/admin/auth/reset-password", {
        email: "ana@finwise.test",
        code: "123456",
        newPassword: "NovaSenha1",
      }),
    );
    expect(mockNavigate).toHaveBeenCalledWith("/login");
  });

  it("shows the backend error for an invalid code", async () => {
    const user = userEvent.setup();
    post
      .mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 })
      .mockRejectedValueOnce(new ApiError("Código inválido ou expirado.", 400, {}));
    renderWithProviders(<ForgotPasswordPage />);

    await requestCode(user);
    await fillReset(user);
    await user.click(screen.getByRole("button", { name: "Redefinir senha" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Código inválido ou expirado."));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("goes back to change the e-mail", async () => {
    const user = userEvent.setup();
    post.mockResolvedValueOnce({ message: "ok", resendAvailableIn: 60 });
    renderWithProviders(<ForgotPasswordPage />);

    await requestCode(user);
    await user.click(await screen.findByRole("button", { name: "Alterar e-mail" }));

    expect(screen.getByLabelText("E-mail")).toHaveValue("ana@finwise.test");
  });
});
