import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "@/lib/api";
import { ConnectBankButton } from "@/components/open-finance/ConnectBankButton";

const widget = vi.hoisted(() => ({ options: null as Record<string, any> | null, init: vi.fn() }));
const mocks = vi.hoisted(() => ({
  createToken: vi.fn(),
  confirm: vi.fn(),
  updateConsents: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("pluggy-connect-sdk", () => ({
  PluggyConnect: class {
    constructor(options: Record<string, any>) {
      widget.options = options;
    }
    init = widget.init;
  },
}));

vi.mock("@/hooks/useOpenFinance", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useOpenFinance")>();
  return {
    ...actual,
    useConnectToken: () => ({ mutateAsync: mocks.createToken, isPending: false }),
    useConfirmConnection: () => ({ mutateAsync: mocks.confirm, isPending: false }),
  };
});
vi.mock("@/hooks/usePrivacy", () => ({
  useUpdateConsents: () => ({ mutateAsync: mocks.updateConsents, isPending: false }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));

const renderButton = (props = {}) =>
  render(
    <MemoryRouter>
      <ConnectBankButton {...props} />
    </MemoryRouter>,
  );

const click = () => userEvent.click(screen.getByRole("button", { name: /conectar banco/i }));

beforeEach(() => {
  vi.clearAllMocks();
  widget.options = null;
  mocks.createToken.mockResolvedValue({ connectToken: "token-1", connectorIds: [601, 612] });
});

describe("ConnectBankButton", () => {
  it("abre o widget em portugues, limitado aos conectores de Open Finance", async () => {
    renderButton();

    await click();

    await waitFor(() => expect(widget.init).toHaveBeenCalled());
    expect(widget.options).toMatchObject({ connectToken: "token-1", connectorIds: [601, 612], language: "pt" });
  });

  it("confirma o item e avisa quando a conexao termina", async () => {
    const onConnected = vi.fn();
    renderButton({ onConnected });
    await click();
    await waitFor(() => expect(widget.init).toHaveBeenCalled());

    await widget.options?.onSuccess({ item: { id: "item-1" } });

    expect(mocks.confirm).toHaveBeenCalledWith("item-1");
    expect(onConnected).toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/conectado/i) }));
  });

  it("convida para upgrade quando o limite recusa a confirmacao apos o widget", async () => {
    mocks.confirm.mockRejectedValue(new ApiError("Limite", 402, null));
    const onConnected = vi.fn();
    renderButton({ onConnected });
    await click();
    await waitFor(() => expect(widget.init).toHaveBeenCalled());

    await widget.options?.onSuccess({ item: { id: "item-1" } });

    expect(await screen.findByRole("link", { name: /planos|upgrade/i })).toBeInTheDocument();
    expect(onConnected).not.toHaveBeenCalled();
  });

  it("avisa quando a confirmacao falha por outro motivo", async () => {
    mocks.confirm.mockRejectedValue(new Error("rede"));
    renderButton();
    await click();
    await waitFor(() => expect(widget.init).toHaveBeenCalled());

    await widget.options?.onSuccess({ item: { id: "item-1" } });

    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });

  it("reconecta atualizando o mesmo item, sem confirmar um novo", async () => {
    mocks.createToken.mockResolvedValue({ connectToken: "t", connectorIds: [], itemId: "item-1" });
    renderButton({ connectionId: "c-1", label: "Conectar banco" });
    await click();
    await waitFor(() => expect(widget.init).toHaveBeenCalled());

    expect(mocks.createToken).toHaveBeenCalledWith("c-1");
    expect(widget.options).toMatchObject({ updateItem: "item-1" });
    expect(widget.options).not.toHaveProperty("connectorIds");

    await widget.options?.onSuccess({ item: { id: "item-1" } });
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("convida para upgrade no 402", async () => {
    mocks.createToken.mockRejectedValue(new ApiError("Plano", 402, null));
    renderButton();

    await click();

    expect(await screen.findByRole("link", { name: /planos|upgrade/i })).toBeInTheDocument();
    expect(widget.init).not.toHaveBeenCalled();
  });

  it("pede consentimento e so entao abre o widget", async () => {
    mocks.createToken
      .mockRejectedValueOnce(new ApiError("x", 403, { code: "OPEN_FINANCE_CONSENT_REQUIRED" }))
      .mockResolvedValueOnce({ connectToken: "t", connectorIds: [] });
    renderButton();

    await click();
    await userEvent.click(await screen.findByRole("button", { name: /autorizar/i }));

    await waitFor(() => expect(widget.init).toHaveBeenCalled());
    expect(mocks.updateConsents).toHaveBeenCalledWith({ openFinance: true });
  });

  it("nao abre o widget se a pessoa recusar o consentimento", async () => {
    mocks.createToken.mockRejectedValue(new ApiError("x", 403, { code: "OPEN_FINANCE_CONSENT_REQUIRED" }));
    renderButton();

    await click();
    await userEvent.click(await screen.findByRole("button", { name: /agora n/i }));

    expect(mocks.updateConsents).not.toHaveBeenCalled();
    expect(widget.init).not.toHaveBeenCalled();
  });

  it("mostra erro generico em falha inesperada", async () => {
    mocks.createToken.mockRejectedValue(new Error("rede"));
    renderButton();

    await click();

    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })),
    );
  });

  it("trata autorizacao pendente como espera, nao como erro", async () => {
    renderButton();
    await click();
    await waitFor(() => expect(widget.init).toHaveBeenCalled());

    widget.options?.onError({ message: "x", data: { item: { executionStatus: "USER_AUTHORIZATION_PENDING" } } });

    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/autoriza/i) }));
    expect(mocks.toast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });

  it("informa erro devolvido pelo widget", async () => {
    renderButton();
    await click();
    await waitFor(() => expect(widget.init).toHaveBeenCalled());

    widget.options?.onError({ message: "Falhou" });

    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" }));
  });
});
