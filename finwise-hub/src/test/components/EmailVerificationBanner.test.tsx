import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EmailVerificationBanner } from "@/components/EmailVerificationBanner";
import { useAuth } from "@/hooks/useAuth";
import { api, ApiError } from "@/lib/api";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { post: vi.fn() } };
});
vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));

const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a) } }));

const refreshUser = vi.fn();

function asUser(emailVerified?: boolean) {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: "u1", email: "maria@test.com", ...(emailVerified === undefined ? {} : { emailVerified }) },
    loading: false,
    refreshUser,
  } as never);
}

function renderBanner() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <EmailVerificationBanner />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
});

describe("EmailVerificationBanner", () => {
  it("não aparece para quem já confirmou, para quem não está logado nem quando o backend não informa", () => {
    asUser(true);
    const { container, rerender } = renderBanner();
    expect(container).toBeEmptyDOMElement();

    asUser(undefined);
    rerender(<QueryClientProvider client={new QueryClient()}><EmailVerificationBanner /></QueryClientProvider>);
    expect(container).toBeEmptyDOMElement();

    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false } as never);
    rerender(<QueryClientProvider client={new QueryClient()}><EmailVerificationBanner /></QueryClientProvider>);
    expect(container).toBeEmptyDOMElement();
  });

  it("avisa que o e-mail não foi confirmado e abre o diálogo com o endereço", async () => {
    asUser(false);
    renderBanner();

    expect(screen.getByRole("status")).toHaveTextContent("Confirme seu e-mail");
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e-mail" }));

    expect(await screen.findByRole("dialog")).toHaveTextContent("maria@test.com");
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeDisabled();
  });

  /** Responde por rota: o diálogo pede um código ao abrir (send) e depois confirma (confirm). */
  function routes(handlers: { send?: () => Promise<unknown>; confirm?: () => Promise<unknown> }) {
    vi.mocked(api.post).mockImplementation(async (path: string) => {
      if (path.endsWith("/send")) return (handlers.send ?? (() => Promise.resolve({ message: "ok", resendAvailableIn: 60 })))();
      return (handlers.confirm ?? (() => Promise.resolve({ message: "E-mail confirmado.", emailVerified: true })))();
    });
  }

  async function openDialog() {
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e-mail" }));
    return screen.findByLabelText("Código");
  }

  it("ao abrir o diálogo já pede o código (contas antigas não tinham nenhum) e trava o reenvio por 60 s", async () => {
    asUser(false);
    routes({});
    renderBanner();

    await openDialog();

    expect(api.post).toHaveBeenCalledWith("/auth/email-verification/send", {});
    expect(await screen.findByRole("button", { name: /enviar novo código em 1:00/i })).toBeDisabled();
    expect(toastSuccess).toHaveBeenCalledWith("Enviamos um código para o seu e-mail.");
  });

  it("fechar e abrir de novo não pede outro código (o anterior deixaria de valer)", async () => {
    asUser(false);
    routes({});
    renderBanner();

    await openDialog();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await openDialog();

    expect(vi.mocked(api.post).mock.calls.filter(([path]) => String(path).endsWith("/send"))).toHaveLength(1);
  });

  it("confirma com o código de 6 dígitos, atualiza o usuário e fecha o diálogo", async () => {
    asUser(false);
    routes({});
    renderBanner();

    await userEvent.type(await openDialog(), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

    expect(api.post).toHaveBeenCalledWith("/auth/email-verification/confirm", { code: "123456" });
    await vi.waitFor(() => expect(refreshUser).toHaveBeenCalled());
    expect(toastSuccess).toHaveBeenCalledWith("E-mail confirmado!");
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("mostra o erro e limpa o campo quando o código é inválido", async () => {
    asUser(false);
    routes({ confirm: () => Promise.reject(new ApiError("Código inválido ou expirado.", 400, null)) });
    renderBanner();

    const input = await openDialog();
    await userEvent.type(input, "000000");
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Código inválido ou expirado");
    expect(input).toHaveValue("");
    expect(refreshUser).not.toHaveBeenCalled();
  });

  // AUTH-06: so o 400 quer dizer "codigo errado"; os outros erros nao apagam o que foi digitado.
  it.each([
    ["429 (muitas tentativas)", new ApiError("Muitas tentativas", 429, null), /muitas tentativas/i],
    ["503 (serviço indisponível)", new ApiError("Indisponível", 503, null), /não foi possível confirmar/i],
    ["falha de rede", new TypeError("Failed to fetch"), /não foi possível confirmar/i],
  ])("%s não vira 'código inválido' e mantém o que foi digitado", async (_label, error, message) => {
    asUser(false);
    routes({ confirm: () => Promise.reject(error) });
    renderBanner();

    const input = await openDialog();
    await userEvent.type(input, "123456");
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));

    await vi.waitFor(() => expect(toastError).toHaveBeenCalledWith(expect.stringMatching(message)));
    expect(screen.queryByText(/código inválido ou expirado/i)).not.toBeInTheDocument();
    expect(input).toHaveValue("123456");
    expect(refreshUser).not.toHaveBeenCalled();
  });

  it("depois da espera, 'Enviar novo código' pede outro e trava de novo", async () => {
    asUser(false);
    let calls = 0;
    routes({ send: async () => ({ message: "ok", resendAvailableIn: calls++ === 0 ? 0 : 60 }) });
    renderBanner();

    await openDialog();
    await userEvent.click(await screen.findByRole("button", { name: "Enviar novo código" }));

    expect(await screen.findByRole("button", { name: /enviar novo código em 1:00/i })).toBeDisabled();
    expect(vi.mocked(api.post).mock.calls.filter(([path]) => String(path).endsWith("/send"))).toHaveLength(2);
  });

  it("respeita o intervalo informado pelo backend (um código acabou de sair), sem alarme", async () => {
    asUser(false);
    routes({ send: () => Promise.reject(new ApiError("Aguarde", 429, { reason: "cooldown", retryAfter: 40 })) });
    renderBanner();

    await openDialog();

    expect(await screen.findByRole("button", { name: /enviar novo código em 0:40/i })).toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explica o limite de 5 códigos por hora", async () => {
    asUser(false);
    routes({ send: () => Promise.reject(new ApiError("Limite", 429, { reason: "hourly_limit", retryAfter: 1500 })) });
    renderBanner();

    await openDialog();

    expect(await screen.findByRole("alert")).toHaveTextContent("Limite de 5 códigos por hora atingido. Tente novamente em 25 min.");
  });

  it("avisa quando o envio falha por outro motivo e deixa tentar de novo", async () => {
    asUser(false);
    routes({ send: () => Promise.reject(new Error("boom")) });
    renderBanner();

    await openDialog();

    await vi.waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Enviar novo código" })).toBeEnabled();
  });

  it("dispensar esconde o aviso nesta sessão e lembra nas próximas páginas", async () => {
    asUser(false);
    const { container, unmount } = renderBanner();

    await userEvent.click(screen.getByRole("button", { name: "Dispensar aviso" }));
    expect(container).toBeEmptyDOMElement();
    expect(window.sessionStorage.getItem("finwise-email-verification-dismissed")).toBe("1");

    unmount();
    const again = renderBanner();
    expect(again.container).toBeEmptyDOMElement();
  });

  it("funciona sem sessionStorage (aba anônima): o aviso some só até a próxima página", async () => {
    asUser(false);
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const { container } = renderBanner();

    expect(screen.getByRole("status")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dispensar aviso" }));
    expect(container).toBeEmptyDOMElement();

    getItem.mockRestore();
    setItem.mockRestore();
  });
});
