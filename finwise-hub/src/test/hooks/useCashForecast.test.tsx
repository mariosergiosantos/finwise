import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useCashForecast, useIgnoreForecastItem } from "@/hooks/useCashForecast";
import { useDataScope } from "@/hooks/useDataScope";

vi.mock("@/lib/api", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")),
  api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useDataScope", async () => ({
  ...(await vi.importActual<typeof import("@/hooks/useDataScope")>("@/hooks/useDataScope")),
  useDataScope: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

function setup() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper, invalidate: vi.spyOn(client, "invalidateQueries") };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1" } } as never);
  vi.mocked(useDataScope).mockReturnValue({ scope: "family" } as never);
});

describe("useCashForecast", () => {
  it("busca no escopo, com usuário, escopo e período na chave", async () => {
    vi.mocked(api.get).mockResolvedValue({ days: [] });
    const { client, wrapper } = setup();
    const { result } = renderHook(() => useCashForecast(60), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/analytics/cash-forecast?days=60&scope=family");
    expect(client.getQueryData(["accounts-summary", "u1", "family", "cash-forecast", 60])).toEqual({ days: [] });
  });

  it("não busca sem usuário nem insiste no 402", async () => {
    vi.mocked(useAuth).mockReturnValue({ user: null } as never);
    renderHook(() => useCashForecast(), { wrapper: setup().wrapper });
    expect(api.get).not.toHaveBeenCalled();

    vi.mocked(useAuth).mockReturnValue({ user: { id: "u1" } } as never);
    vi.mocked(api.get).mockRejectedValue(new ApiError("plano", 402, {}));
    const { result } = renderHook(() => useCashForecast(), { wrapper: setup().wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});

describe("useIgnoreForecastItem", () => {
  it("ignora, volta a contar e recarrega a previsão", async () => {
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useIgnoreForecastItem(), { wrapper });
    await act(() => result.current.mutateAsync({ itemKey: "detected:a:x & y", ignored: true }));
    expect(api.post).toHaveBeenCalledWith("/analytics/cash-forecast/ignored", { itemKey: "detected:a:x & y" });
    await act(() => result.current.mutateAsync({ itemKey: "detected:a:x & y", ignored: false }));
    expect(api.delete).toHaveBeenCalledWith("/analytics/cash-forecast/ignored?itemKey=detected%3Aa%3Ax%20%26%20y");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["accounts-summary"] });
  });

  it("erro avisa", async () => {
    vi.mocked(api.post).mockRejectedValue(new Error("rede"));
    const { result } = renderHook(() => useIgnoreForecastItem(), { wrapper: setup().wrapper });
    await act(() => result.current.mutateAsync({ itemKey: "k", ignored: true }).catch(() => undefined));
    expect(toast.error).toHaveBeenCalled();
  });
});
