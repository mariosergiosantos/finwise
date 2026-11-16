import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

let api: typeof import("@/lib/api")["api"];
let setAccessToken: typeof import("@/lib/api")["setAccessToken"];

function mockFetch(status: number, body: unknown, ok?: boolean) {
  return vi.fn().mockResolvedValue({
    status,
    ok: ok ?? (status >= 200 && status < 300),
    json: () => Promise.resolve(body),
  });
}

beforeEach(async () => {
  vi.resetModules();
  ({ api, setAccessToken } = await import("@/lib/api"));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("api.get", () => {
  it("envia GET com Authorization quando há token em memória", async () => {
    setAccessToken("test-token");
    global.fetch = mockFetch(200, { id: 1 });

    const result = await api.get("/test");

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/test"),
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
        headers: expect.objectContaining({ Authorization: "Bearer test-token" }),
      })
    );
    expect(result).toEqual({ id: 1 });
  });

  it("rotas não-auth usam same-origin; rotas /auth usam include", async () => {
    setAccessToken("test-token");
    global.fetch = mockFetch(200, { ok: true });

    await api.get("/transactions");
    await api.get("/auth/me");

    const calls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0][1].credentials).toBe("same-origin");
    expect(calls[1][1].credentials).toBe("include");
  });

  it("envia GET sem Authorization quando não há token", async () => {
    global.fetch = mockFetch(200, { data: "ok" });

    await api.get("/test");

    const [, options] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(options.headers?.Authorization).toBeUndefined();
    expect(options.credentials).toBe("same-origin");
  });

  it("retorna objeto vazio para 204 No Content", async () => {
    global.fetch = vi.fn().mockResolvedValue({ status: 204, ok: true, json: () => Promise.resolve(null) });

    const result = await api.get("/test");
    expect(result).toEqual({});
  });

  it("lança erro com mensagem da API em resposta não-ok", async () => {
    global.fetch = mockFetch(400, { message: "Bad request" }, false);

    await expect(api.get("/test")).rejects.toThrow("Bad request");
  });

  it("lança ApiError com status e body da resposta para quem precisar tratar um código específico", async () => {
    const body = { message: "Checkout obrigatório.", checkoutRequired: true };
    global.fetch = mockFetch(402, body, false);

    const { ApiError } = await import("@/lib/api");
    await expect(api.get("/test")).rejects.toMatchObject({
      name: "ApiError",
      status: 402,
      body,
    });
    expect(ApiError).toBeDefined();
  });

  it("usa errors[0].message quando message é o genérico 'Validation Error' (auth-service Zod)", async () => {
    const body = {
      message: "Validation Error",
      errors: [{ message: "A senha deve ter no minimo 8 caracteres." }, { message: "outro erro" }],
    };
    global.fetch = mockFetch(400, body, false);

    await expect(api.get("/test")).rejects.toMatchObject({
      message: "A senha deve ter no minimo 8 caracteres.",
      status: 400,
      body,
    });
  });

  it("mantém 'Validation Error' quando errors está ausente ou vazio", async () => {
    global.fetch = mockFetch(400, { message: "Validation Error" }, false);
    await expect(api.get("/test")).rejects.toThrow("Validation Error");

    global.fetch = mockFetch(400, { message: "Validation Error", errors: [] }, false);
    await expect(api.get("/test")).rejects.toThrow("Validation Error");
  });

  it("mantém message original quando não é 'Validation Error', mesmo com errors presente", async () => {
    const body = { message: "Checkout obrigatório.", errors: [{ message: "ignorado" }] };
    global.fetch = mockFetch(402, body, false);

    await expect(api.get("/test")).rejects.toMatchObject({ message: "Checkout obrigatório." });
  });

  it("ignora errors[0] sem message string e usa o fallback genérico", async () => {
    global.fetch = mockFetch(400, { message: "Validation Error", errors: [{ code: "too_small" }] }, false);
    await expect(api.get("/test")).rejects.toThrow("Validation Error");
  });
});

describe("api.post", () => {
  it("envia POST com body JSON (rota não-auth usa same-origin)", async () => {
    global.fetch = mockFetch(201, { id: 42 });

    await api.post("/items", { name: "test" });

    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        body: JSON.stringify({ name: "test" }),
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      })
    );
  });
});

describe("api — 401 token refresh", () => {
  it("faz retry com novo token após refresh bem-sucedido", async () => {
    setAccessToken("old-token");

    let callCount = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/auth/refresh")) {
        return Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ token: "new-token" }),
        });
      }
      callCount++;
      if (callCount === 1) {
        return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ data: "ok" }) });
    });

    const result = await api.get("/protected");
    expect(result).toEqual({ data: "ok" });
  });

  it("refresh envia POST sem body e com credentials:include", async () => {
    setAccessToken("old-token");

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/auth/refresh")) {
        return Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ token: "new-token" }),
        });
      }
      return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
    });

    await api.get("/protected").catch(() => {});

    const refreshCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.find(([url]) =>
      String(url).includes("/auth/refresh")
    );
    expect(refreshCall).toBeDefined();
    expect(refreshCall![1]).toMatchObject({ method: "POST", credentials: "include" });
    expect(refreshCall![1].body).toBeUndefined();
  });

  it("não entra em loop infinito quando 401 persiste mesmo após refresh bem-sucedido", async () => {
    setAccessToken("old-token");

    const logoutSpy = vi.fn();
    window.addEventListener("auth:logout", logoutSpy);

    // /auth/refresh sempre renova com sucesso, mas a rota protegida nunca aceita
    // o token: sem o guard de retry único isso recairia em refresh→401→refresh.
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/auth/refresh")) {
        return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ token: "new-token" }) });
      }
      return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
    });

    await expect(api.get("/protected")).rejects.toThrow("Sessão expirada");
    expect(logoutSpy).toHaveBeenCalled();

    const refreshCalls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) =>
      String(url).includes("/auth/refresh")
    );
    expect(refreshCalls).toHaveLength(1);

    window.removeEventListener("auth:logout", logoutSpy);
  });

  it("dispara auth:logout e lança erro quando refresh falha", async () => {
    setAccessToken("old-token");

    const logoutSpy = vi.fn();
    window.addEventListener("auth:logout", logoutSpy);

    global.fetch = vi.fn().mockResolvedValue({
      status: 401,
      ok: false,
      json: () => Promise.resolve({}),
    });

    await expect(api.get("/protected")).rejects.toThrow("Sessão expirada");
    expect(logoutSpy).toHaveBeenCalled();

    window.removeEventListener("auth:logout", logoutSpy);
  });

  it("fila requisições concorrentes durante refresh em andamento", async () => {
    setAccessToken("old-token");

    let refreshResolver: ((value: unknown) => void) | null = null;
    const refreshPromise = new Promise((resolve) => {
      refreshResolver = resolve;
    });

    let protectedCalls = 0;
    global.fetch = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes("/auth/refresh")) return refreshPromise;
      protectedCalls += 1;
      if (protectedCalls <= 2) {
        return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({
        status: 200,
        ok: true,
        json: () => Promise.resolve({ data: options?.headers ? "retried" : "ok" }),
      });
    });

    const firstRequest = api.get("/protected");
    await Promise.resolve();
    const secondRequest = api.get("/protected");

    refreshResolver?.({
      status: 200,
      ok: true,
      json: () => Promise.resolve({ token: "new-token" }),
    });

    await expect(firstRequest).resolves.toEqual({ data: "retried" });
    await expect(secondRequest).resolves.toEqual({ data: "retried" });
    expect(
      (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) =>
        String(url).includes("/auth/refresh")
      )
    ).toHaveLength(1);
  });
});

describe("api.download", () => {
  function mockBlobFetch(status: number, headers: Record<string, string>, blob: Blob, errorBody?: unknown) {
    return vi.fn().mockResolvedValue({
      status,
      ok: status >= 200 && status < 300,
      headers: { get: (name: string) => headers[name] ?? null },
      blob: () => Promise.resolve(blob),
      json: () => Promise.resolve(errorBody),
    });
  }

  it("devolve o blob e o nome do arquivo sugerido pelo servidor, com Authorization", async () => {
    setAccessToken("test-token");
    const blob = new Blob(["a;b"], { type: "text/csv" });
    global.fetch = mockBlobFetch(200, { "Content-Disposition": 'attachment; filename="finwise-transacoes-2026-11-14.csv"' }, blob);

    const file = await api.download("/transactions/export?month=5");

    expect(file.blob).toBe(blob);
    expect(file.filename).toBe("finwise-transacoes-2026-11-14.csv");
    expect(file.truncated).toBe(false);
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/transactions/export?month=5"),
      expect.objectContaining({ method: "GET", headers: expect.objectContaining({ Authorization: "Bearer test-token" }) }),
    );
  });

  it("marca truncated quando o servidor avisa que cortou o arquivo", async () => {
    global.fetch = mockBlobFetch(200, { "X-Export-Truncated": "true" }, new Blob(["x"]));

    expect((await api.download("/x")).truncated).toBe(true);
  });

  it("filename é null quando o servidor não informa", async () => {
    global.fetch = mockBlobFetch(200, {}, new Blob(["x"]));

    expect((await api.download("/x")).filename).toBeNull();
  });

  it("em erro lê o corpo como JSON e lança ApiError", async () => {
    global.fetch = mockBlobFetch(400, {}, new Blob([]), { message: "Filtro inválido" });

    await expect(api.download("/x")).rejects.toMatchObject({ message: "Filtro inválido", status: 400 });
  });

  it("renova o token no 401 e repete o download como arquivo", async () => {
    setAccessToken("expired");
    const blob = new Blob(["ok"]);
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ status: 401, ok: false, headers: { get: () => null }, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ status: 200, ok: true, json: () => Promise.resolve({ token: "new-token" }) })
      .mockResolvedValueOnce({ status: 200, ok: true, headers: { get: () => null }, blob: () => Promise.resolve(blob) });

    const file = await api.download("/transactions/export");

    expect(file.blob).toBe(blob);
    expect(global.fetch).toHaveBeenLastCalledWith(
      expect.stringContaining("/transactions/export"),
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer new-token" }) }),
    );
  });
});

describe("api.upload", () => {
  it("envia FormData POST com Authorization (sem credentials — rota não-auth)", async () => {
    setAccessToken("tok");
    global.fetch = mockFetch(200, { parsed: [] });

    const file = new File(["content"], "test.pdf", { type: "application/pdf" });
    await api.upload("/upload", file);

    const [, options] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(options.method).toBe("POST");
    expect(options.credentials).toBeUndefined();
    expect(options.body).toBeInstanceOf(FormData);
    expect(options.headers?.Authorization).toBe("Bearer tok");
  });

  it("envia campos extras junto do arquivo no FormData (conciliação)", async () => {
    setAccessToken("tok");
    global.fetch = mockFetch(200, {});

    await api.upload("/upload", new File(["c"], "f.xlsx"), { accountId: "acc-1", month: "11" });

    const body = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body as FormData;
    expect(body.get("accountId")).toBe("acc-1");
    expect(body.get("month")).toBe("11");
    expect((body.get("file") as File).name).toBe("f.xlsx");
  });

  it("dispara auth:logout quando upload retorna 401 e refresh falha", async () => {
    setAccessToken("tok");

    const logoutSpy = vi.fn();
    window.addEventListener("auth:logout", logoutSpy);

    global.fetch = vi.fn().mockResolvedValue({
      status: 401,
      ok: false,
      json: () => Promise.resolve({}),
    });

    const file = new File(["data"], "file.pdf");
    await expect(api.upload("/upload", file)).rejects.toThrow("Sessão expirada");
    expect(logoutSpy).toHaveBeenCalled();

    window.removeEventListener("auth:logout", logoutSpy);
  });
});

describe("api — URL base", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // Em produção o bundle é compilado com a API na mesma origem (VITE_API_URL=/api
  // ou /). Uma barra final concatenada ao path geraria `//auth/...`, que o
  // navegador lê como URL de protocolo relativo apontando para o host "auth".
  it.each([
    ["/api/", "/api/transactions"],
    ["/api", "/api/transactions"],
    ["/", "/transactions"],
    ["http://localhost:9000/", "http://localhost:9000/transactions"],
  ])("VITE_API_URL=%s monta %s", async (base, expected) => {
    vi.stubEnv("VITE_API_URL", base);
    vi.resetModules();
    const mod = await import("@/lib/api");
    global.fetch = mockFetch(200, {});

    await mod.api.get("/transactions");

    expect(global.fetch).toHaveBeenCalledWith(expected, expect.anything());
  });
});
