import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();
const dispatchEventSpy = vi.spyOn(window, "dispatchEvent");

vi.stubGlobal("fetch", fetchMock);

describe("api", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    dispatchEventSpy.mockClear();
    vi.resetModules();
  });

  it("sends auth headers and parses json responses", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ ok: true }),
    });
    const { api, setAccessToken } = await import("./api");
    setAccessToken("access-token");

    await expect(api.get("/plans")).resolves.toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4001/plans",
      expect.objectContaining({
        credentials: "include",
        headers: expect.objectContaining({
          Authorization: "Bearer access-token",
          "Content-Type": "application/json",
        }),
      }),
    );
  });

  it("returns an empty object for 204 responses", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 204 });
    const { api } = await import("./api");

    await expect(api.delete("/coupons/coupon-1")).resolves.toEqual({});
  });

  it("serializes request bodies for write methods", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ saved: true }),
    });
    const { api } = await import("./api");

    await api.post("/plans", { name: "Pro" });
    await api.put("/plans/plan-1", { name: "Plus" });
    await api.patch("/plans/plan-1", { isActive: false });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "Pro" }) }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ name: "Plus" }) }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      expect.any(String),
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ isActive: false }) }),
    );
  });

  it("throws backend error messages", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: () => Promise.resolve({ message: "sem permissao" }),
    });
    const { api } = await import("./api");

    await expect(api.get("/admins")).rejects.toThrow("sem permissao");
  });

  it("exposes status and body of failed responses through ApiError", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: () => Promise.resolve({ message: "Aguarde", reason: "cooldown", retryAfter: 30 }),
    });
    const { api, ApiError } = await import("./api");

    const error = await api.post("/admin/auth/forgot-password", {}).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, body: { reason: "cooldown", retryAfter: 30 }, message: "Aguarde" });
  });

  it("falls back to a generic message when the error body has none", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) });
    const { api } = await import("./api");

    await expect(api.get("/admins")).rejects.toThrow("Algo deu errado");
  });

  it("refreshes the token once and retries the original request", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ accessToken: "new-token" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ data: [] }),
      });
    const { api } = await import("./api");

    await expect(api.get("/plans")).resolves.toEqual({ data: [] });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "http://localhost:4001/plans",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer new-token" }),
      }),
    );
  });

  it("queues concurrent 401 responses behind a single refresh", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ accessToken: "queued-token" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ first: true }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ second: true }),
      });
    const { api } = await import("./api");

    await expect(Promise.all([api.get("/a"), api.get("/b")])).resolves.toEqual(
      expect.arrayContaining([{ first: true }, { second: true }]),
    );

    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/admin/auth/refresh"))).toHaveLength(1);
  });

  it("dispatches logout event and throws when refresh fails", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({ message: "refresh failed" }) });
    const { api } = await import("./api");

    await expect(api.get("/plans")).rejects.toThrow(/expirada/i);

    expect(dispatchEventSpy).toHaveBeenCalledWith(expect.objectContaining({ type: "admin-auth:logout" }));
  });
});

describe("api — 401 nas rotas de autenticação (ADM-07)", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    dispatchEventSpy.mockClear();
    vi.resetModules();
  });

  it.each(["/admin/auth/login", "/admin/auth/forgot-password", "/admin/auth/reset-password"])(
    "401 em %s mostra a mensagem do backend, sem refresh nem logout",
    async (path) => {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: () => Promise.resolve({ message: "Credenciais inválidas" }),
      });
      const { api, ApiError } = await import("./api");

      const error = await api.post(path, { email: "a@b.c", password: "x" }).catch((err: unknown) => err);

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status: 401, message: "Credenciais inválidas" });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(dispatchEventSpy).not.toHaveBeenCalled();
    },
  );

  it("não repete o refresh quando a requisição reenviada com o token novo também volta 401", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve({ accessToken: "new-token" }) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) });
    const { api } = await import("./api");

    await expect(api.get("/plans")).rejects.toThrow(/expirada/i);

    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/admin/auth/refresh"))).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(dispatchEventSpy).toHaveBeenCalledWith(expect.objectContaining({ type: "admin-auth:logout" }));
  });

  it("resposta que não é JSON (proxy devolvendo HTML) vira mensagem amigável, não 'Unexpected token'", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: () => Promise.reject(new SyntaxError("Unexpected token <")),
    });
    const { api } = await import("./api");

    const error = await api.get("/plans").catch((err: unknown) => err);

    expect(error).toMatchObject({ status: 502, message: "Algo deu errado" });
  });

  it("resposta 200 que não é JSON também não vaza o erro de parse", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError("Unexpected token <")),
    });
    const { api } = await import("./api");

    await expect(api.get("/plans")).rejects.toThrow("Resposta inesperada do servidor");
  });
});

describe("api — URL base", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // Em produção o bundle é compilado com VITE_ADMIN_API_URL=/ (mesma origem).
  // Uma barra final concatenada ao path geraria `//admin/...`, que o navegador
  // lê como URL de protocolo relativo apontando para o host "admin".
  it.each([
    ["/", "/admin/plans"],
    ["http://localhost:4001/", "http://localhost:4001/admin/plans"],
  ])("VITE_ADMIN_API_URL=%s monta %s", async (base, expected) => {
    vi.stubEnv("VITE_ADMIN_API_URL", base);
    vi.resetModules();
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({}),
    });
    const { api } = await import("./api");

    await api.get("/admin/plans");

    expect(fetchMock).toHaveBeenCalledWith(expected, expect.anything());
  });
});
