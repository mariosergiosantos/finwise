import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  useConsents,
  useUpdateConsents,
  useExportRequests,
  useRequestExport,
  useDownloadExport,
  useDeleteAccount,
  privacyKeys,
  exportRefetchInterval,
  EXPORT_POLL_INTERVAL_MS,
  type ExportRequest,
} from "@/hooks/usePrivacy";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { toast } from "sonner";

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
    download: vi.fn(),
  },
}));

vi.mock("@/lib/download", () => ({ saveBlob: vi.fn() }));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const mockUser = { id: "user-1", email: "u@t.com" };
const mockSignOut = vi.fn();

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { wrapper: Wrapper, queryClient };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({
    user: mockUser,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: mockSignOut,
  });
});

describe("useConsents", () => {
  it("usa GET /me/consents e inclui user.id na query key", async () => {
    vi.mocked(api.get).mockResolvedValue({
      cookiesFunctional: true,
      cookiesAnalytics: false,
      marketingEmails: false,
      aiProcessing: true,
    });

    const { wrapper, queryClient } = makeWrapper();
    const { result } = renderHook(() => useConsents(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(api.get).toHaveBeenCalledWith("/me/consents");
    expect(queryClient.getQueryData(privacyKeys.consents(mockUser.id))).toBeDefined();
  });

  it("não dispara query sem user (enabled gate)", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });

    const { wrapper } = makeWrapper();
    renderHook(() => useConsents(), { wrapper });
    expect(api.get).not.toHaveBeenCalled();
  });
});

describe("useUpdateConsents", () => {
  it("envia POST /me/consents e invalida a query", async () => {
    vi.mocked(api.post).mockResolvedValue({});

    const { wrapper, queryClient } = makeWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useUpdateConsents(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ marketingEmails: true });
    });

    expect(api.post).toHaveBeenCalledWith("/me/consents", { marketingEmails: true });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: privacyKeys.consents(mockUser.id),
    });
  });
});

describe("useExportRequests", () => {
  it("usa GET /me/export/requests", async () => {
    vi.mocked(api.get).mockResolvedValue([]);

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useExportRequests(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/me/export/requests");
  });
});

// AUTH-07: a lista se atualiza sozinha enquanto houver pedido na fila ou em processamento.
describe("exportRefetchInterval", () => {
  const req = (status: ExportRequest["status"]) => ({ id: status, status, createdAt: "2026-05-14" }) as ExportRequest;

  it.each(["pending", "processing"] as const)("faz polling quando há pedido %s", (status) => {
    expect(exportRefetchInterval([req("ready"), req(status)])).toBe(EXPORT_POLL_INTERVAL_MS);
  });

  it("para o polling quando tudo terminou, falhou ou não há dados", () => {
    expect(exportRefetchInterval([req("ready"), req("failed")])).toBe(false);
    expect(exportRefetchInterval([])).toBe(false);
    expect(exportRefetchInterval(undefined)).toBe(false);
  });

  it("useExportRequests usa esse intervalo na query", async () => {
    vi.mocked(api.get).mockResolvedValue([req("pending")]);
    const { wrapper, queryClient } = makeWrapper();
    const { result } = renderHook(() => useExportRequests(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const query = queryClient.getQueryCache().find({ queryKey: privacyKeys.exportRequests(mockUser.id) });
    const interval = (query?.options as { refetchInterval?: (q: unknown) => unknown }).refetchInterval;
    expect(interval?.(query)).toBe(EXPORT_POLL_INTERVAL_MS);
  });
});

describe("useRequestExport", () => {
  it("não promete e-mail de aviso: diz onde acompanhar o pedido", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "req-1", status: "pending", createdAt: "2026-05-14" });
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useRequestExport(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync();
    });

    const message = vi.mocked(toast.success).mock.calls.slice(-1)[0]?.[0] as string;
    expect(message).not.toMatch(/notificad/i);
    expect(message).toMatch(/lista/i);
  });

  it("usa POST /me/export e invalida exportRequests", async () => {
    vi.mocked(api.post).mockResolvedValue({ id: "req-1", status: "pending", createdAt: "2026-05-14" });

    const { wrapper, queryClient } = makeWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useRequestExport(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(api.post).toHaveBeenCalledWith("/me/export", {});
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: privacyKeys.exportRequests(mockUser.id),
    });
  });
});

describe("useDeleteAccount", () => {
  it("usa DELETE /me, limpa cache e dispara signOut", async () => {
    vi.mocked(api.delete).mockResolvedValue(undefined);

    const { wrapper, queryClient } = makeWrapper();
    queryClient.setQueryData(["transactions"], [{ id: "tx" }]);

    const { result } = renderHook(() => useDeleteAccount(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(api.delete).toHaveBeenCalledWith("/me");
    expect(queryClient.getQueryData(["transactions"])).toBeUndefined();
    expect(mockSignOut).toHaveBeenCalled();
  });
});

describe("useDownloadExport", () => {
  // Regressão: o link era um <a href> sem o token (que só existe em memória) e sem o prefixo da API,
  // então o download nunca funcionava. Agora passa pela API autenticada.
  it("baixa pela API autenticada e entrega o arquivo com o nome que o servidor mandou", async () => {
    const blob = new Blob(["x"]);
    vi.mocked(api.download).mockResolvedValue({ blob, filename: "meus-dados.json.gz", truncated: false });
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useDownloadExport(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync("/me/export/download/e1");
    });

    expect(api.download).toHaveBeenCalledWith("/me/export/download/e1");
    expect(saveBlob).toHaveBeenCalledWith(blob, "meus-dados.json.gz");
  });

  it("usa um nome padrão quando o servidor não informa o arquivo", async () => {
    const blob = new Blob(["x"]);
    vi.mocked(api.download).mockResolvedValue({ blob, filename: null, truncated: false });
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useDownloadExport(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync("/me/export/download/e1");
    });

    expect(saveBlob).toHaveBeenCalledWith(blob, "finwise-meus-dados.gz");
  });

  it("mostra a mensagem do servidor quando o link expirou", async () => {
    vi.mocked(api.download).mockRejectedValue(new Error("O link de download expirou."));
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useDownloadExport(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync("/me/export/download/e1").catch(() => undefined);
    });

    expect(toast.error).toHaveBeenCalledWith("O link de download expirou.");
    expect(saveBlob).not.toHaveBeenCalled();
  });
});
