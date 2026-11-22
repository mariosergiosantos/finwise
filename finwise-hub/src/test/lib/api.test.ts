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
    globalThis.fetch = mockFetch(200, { id: 1 });

    const result = await api.get("/test");

    expect(globalThis.fetch).toHaveBeenCalledWith(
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
    globalThis.fetch = mockFetch(200, { ok: true });

    await api.get("/transactions");
    await api.get("/auth/me");

    const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0][1].credentials).toBe("same-origin");
    expect(calls[1][1].credentials).toBe("include");
  });

  it("envia GET sem Authorization quando não há token", async () => {
    globalThis.fetch = mockFetch(200, { data: "ok" });

    await api.get("/test");

    const [, options] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(options.headers?.Authorization).toBeUndefined();
    expect(options.credentials).toBe("same-origin");
  });

  it("retorna objeto vazio para 204 No Content", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ status: 204, ok: true, json: () => Promise.resolve(null) });

    const result = await api.get("/test");
    expect(result).toEqual({});
  });

  it("lança erro com mensagem da API em resposta não-ok", async () => {
    globalThis.fetch = mockFetch(400, { message: "Bad request" }, false);

    await expect(api.get("/test")).rejects.toThrow("Bad request");
  });

  it("lança ApiError com status e body da resposta para quem precisar tratar um código específico", async () => {
    const body = { message: "Checkout obrigatório.", checkoutRequired: true };
    globalThis.fetch = mockFetch(402, body, false);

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
    globalThis.fetch = mockFetch(400, body, false);

    await expect(api.get("/test")).rejects.toMatchObject({
      message: "A senha deve ter no minimo 8 caracteres.",
      status: 400,
      body,
    });
  });

  // O texto cru ("Validation Error") era mostrado ao usuário em inglês.
  it("traduz 'Validation Error' quando errors está ausente ou vazio", async () => {
    globalThis.fetch = mockFetch(400, { message: "Validation Error" }, false);
    await expect(api.get("/test")).rejects.toThrow("Os dados informados não são válidos. Revise e tente de novo.");

    globalThis.fetch = mockFetch(400, { message: "Validation Error", errors: [] }, false);
    await expect(api.get("/test")).rejects.toThrow("Os dados informados não são válidos. Revise e tente de novo.");
  });

  it("mantém message original quando não é 'Validation Error', mesmo com errors presente", async () => {
    const body = { message: "Checkout obrigatório.", errors: [{ message: "ignorado" }] };
    globalThis.fetch = mockFetch(402, body, false);

    await expect(api.get("/test")).rejects.toMatchObject({ message: "Checkout obrigatório." });
  });

  it("ignora errors[0] sem message string e usa a mensagem de dados inválidos", async () => {
    globalThis.fetch = mockFetch(400, { message: "Validation Error", errors: [{ code: "too_small" }] }, false);
    await expect(api.get("/test")).rejects.toThrow("Os dados informados não são válidos. Revise e tente de novo.");
  });
});

describe("api — mensagens de erro em português", () => {
  it("'Internal Server Error' vira uma mensagem amigável", async () => {
    globalThis.fetch = mockFetch(500, { message: "Internal Server Error" }, false);

    await expect(api.get("/test")).rejects.toThrow("Erro interno do servidor. Tente de novo em instantes.");
  });

  it("resposta sem mensagem usa um texto padrão em português, não 'Something went wrong'", async () => {
    globalThis.fetch = mockFetch(500, {}, false);

    await expect(api.get("/test")).rejects.toThrow("Algo deu errado. Tente de novo em instantes.");
  });

  it("mantém o status e o corpo no erro traduzido", async () => {
    globalThis.fetch = mockFetch(500, { message: "Internal Server Error", requestId: "r1" }, false);

    await expect(api.get("/test")).rejects.toMatchObject({ status: 500, body: { requestId: "r1" } });
  });

  // O gateway devolve HTML (502/503/504) quando um serviço está fora: response.json() lançava
  // "Unexpected token <" e era isso que a pessoa lia.
  it("resposta que não é JSON (gateway) diz que o servidor está indisponível", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ status: 502, ok: false, json: () => Promise.reject(new SyntaxError("Unexpected token <")) });

    await expect(api.get("/test")).rejects.toMatchObject({
      message: "O servidor está indisponível no momento. Tente de novo em instantes.",
      status: 502,
    });
  });

  // O fetch rejeita com TypeError "Failed to fetch" sem rede. Continua sendo TypeError (o chat detecta assim).
  it("sem rede, avisa em português e continua sendo um TypeError", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));

    const error = (await api.get("/test").catch((e: unknown) => e)) as Error;

    expect(error).toBeInstanceOf(TypeError);
    expect(error.message).toBe("Sem conexão com o servidor. Verifique sua internet e tente de novo.");
  });

  it("upload sem mensagem do servidor não mostra 'Upload failed'", async () => {
    globalThis.fetch = mockFetch(500, {}, false);

    await expect(api.upload("/upload", new File(["c"], "f.csv"))).rejects.toThrow("Não foi possível enviar o arquivo. Tente de novo.");
  });

  // Antes o upload perdia o status: um 402 em /invoices/parse não era reconhecido como falta de plano.
  it("upload preserva o status (um 402 de plano continua reconhecível)", async () => {
    globalThis.fetch = mockFetch(402, { message: "Plano superior", featureKey: "invoice_parsing" }, false);

    await expect(api.upload("/upload", new File(["c"], "f.csv"))).rejects.toMatchObject({ status: 402, message: "Plano superior" });
  });

  // IMP-07: /invoices/parse recusa arquivo com linhas demais (413) e uso excessivo (429); a tela mostra o texto do servidor.
  it.each([
    [413, "O arquivo tem 2.500 lançamentos, mais que o máximo de 1.000 por arquivo. Divida o arquivo por período e envie de novo."],
    [429, "Muitas requisições em pouco tempo. Tente de novo em 40 minutos."],
  ])("upload mostra a mensagem do servidor num %i", async (status, message) => {
    globalThis.fetch = mockFetch(status, { message, code: "X" }, false);

    await expect(api.upload("/invoices/parse", new File(["c"], "f.csv"))).rejects.toMatchObject({ status, message });
  });
});

describe("api.post", () => {
  it("envia POST com body JSON (rota não-auth usa same-origin)", async () => {
    globalThis.fetch = mockFetch(201, { id: 42 });

    await api.post("/items", { name: "test" });

    expect(globalThis.fetch).toHaveBeenCalledWith(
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
    globalThis.fetch = vi.fn().mockImplementation((url: string) => {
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

    globalThis.fetch = vi.fn().mockImplementation((url: string) => {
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

    const refreshCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.find(([url]) =>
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
    globalThis.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/auth/refresh")) {
        return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ token: "new-token" }) });
      }
      return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
    });

    await expect(api.get("/protected")).rejects.toThrow("Sessão expirada");
    expect(logoutSpy).toHaveBeenCalled();

    const refreshCalls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) =>
      String(url).includes("/auth/refresh")
    );
    expect(refreshCalls).toHaveLength(1);

    window.removeEventListener("auth:logout", logoutSpy);
  });

  it("dispara auth:logout e lança erro quando refresh falha", async () => {
    setAccessToken("old-token");

    const logoutSpy = vi.fn();
    window.addEventListener("auth:logout", logoutSpy);

    globalThis.fetch = vi.fn().mockResolvedValue({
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

    let refreshResolver = (_value: unknown): void => undefined;
    const refreshPromise = new Promise((resolve) => {
      refreshResolver = resolve;
    });

    let protectedCalls = 0;
    globalThis.fetch = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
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

    refreshResolver({
      status: 200,
      ok: true,
      json: () => Promise.resolve({ token: "new-token" }),
    });

    await expect(firstRequest).resolves.toEqual({ data: "retried" });
    await expect(secondRequest).resolves.toEqual({ data: "retried" });
    expect(
      (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) =>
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
    globalThis.fetch = mockBlobFetch(200, { "Content-Disposition": 'attachment; filename="finwise-transacoes-2026-11-14.csv"' }, blob);

    const file = await api.download("/transactions/export?month=5");

    expect(file.blob).toBe(blob);
    expect(file.filename).toBe("finwise-transacoes-2026-11-14.csv");
    expect(file.truncated).toBe(false);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/transactions/export?month=5"),
      expect.objectContaining({ method: "GET", headers: expect.objectContaining({ Authorization: "Bearer test-token" }) }),
    );
  });

  it("marca truncated quando o servidor avisa que cortou o arquivo", async () => {
    globalThis.fetch = mockBlobFetch(200, { "X-Export-Truncated": "true" }, new Blob(["x"]));

    expect((await api.download("/x")).truncated).toBe(true);
  });

  it("filename é null quando o servidor não informa", async () => {
    globalThis.fetch = mockBlobFetch(200, {}, new Blob(["x"]));

    expect((await api.download("/x")).filename).toBeNull();
  });

  it("em erro lê o corpo como JSON e lança ApiError", async () => {
    globalThis.fetch = mockBlobFetch(400, {}, new Blob([]), { message: "Filtro inválido" });

    await expect(api.download("/x")).rejects.toMatchObject({ message: "Filtro inválido", status: 400 });
  });

  it("renova o token no 401 e repete o download como arquivo", async () => {
    setAccessToken("expired");
    const blob = new Blob(["ok"]);
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce({ status: 401, ok: false, headers: { get: () => null }, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ status: 200, ok: true, json: () => Promise.resolve({ token: "new-token" }) })
      .mockResolvedValueOnce({ status: 200, ok: true, headers: { get: () => null }, blob: () => Promise.resolve(blob) });

    const file = await api.download("/transactions/export");

    expect(file.blob).toBe(blob);
    expect(globalThis.fetch).toHaveBeenLastCalledWith(
      expect.stringContaining("/transactions/export"),
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer new-token" }) }),
    );
  });
});

describe("api.upload", () => {
  it("envia FormData POST com Authorization (sem credentials — rota não-auth)", async () => {
    setAccessToken("tok");
    globalThis.fetch = mockFetch(200, { parsed: [] });

    const file = new File(["content"], "test.pdf", { type: "application/pdf" });
    await api.upload("/upload", file);

    const [, options] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(options.method).toBe("POST");
    expect(options.credentials).toBeUndefined();
    expect(options.body).toBeInstanceOf(FormData);
    expect(options.headers?.Authorization).toBe("Bearer tok");
  });

  it("envia campos extras junto do arquivo no FormData (conciliação)", async () => {
    setAccessToken("tok");
    globalThis.fetch = mockFetch(200, {});

    await api.upload("/upload", new File(["c"], "f.xlsx"), { accountId: "acc-1", month: "11" });

    const body = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body as FormData;
    expect(body.get("accountId")).toBe("acc-1");
    expect(body.get("month")).toBe("11");
    expect((body.get("file") as File).name).toBe("f.xlsx");
  });

  it("dispara auth:logout quando upload retorna 401 e refresh falha", async () => {
    setAccessToken("tok");

    const logoutSpy = vi.fn();
    window.addEventListener("auth:logout", logoutSpy);

    globalThis.fetch = vi.fn().mockResolvedValue({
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

// AUTH-05 (auditoria QA 2026-11-21): o upload chamava tryRefresh por conta
// propria. Com a rotacao estrita no auth-service, dois refresh com o mesmo
// cookie na mesma aba sao desnecessarios e arriscados: todos dividem um so.
describe("refresh compartilhado", () => {
  function deferredRefresh() {
    let resolve: ((value: unknown) => void) | null = null;
    const promise = new Promise((r) => {
      resolve = r;
    });
    return {
      promise,
      succeed: (token: string) =>
        resolve?.({ status: 200, ok: true, json: () => Promise.resolve({ token }) }),
    };
  }

  const refreshCalls = () =>
    (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) =>
      String(url).includes("/auth/refresh")
    );

  it("upload e requisição comum com 401 ao mesmo tempo disparam um único refresh", async () => {
    setAccessToken("old-token");
    const refresh = deferredRefresh();
    const seen: Record<string, number> = {};

    globalThis.fetch = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes("/auth/refresh")) return refresh.promise;
      const auth = (options?.headers as Record<string, string> | undefined)?.Authorization;
      seen[url] = (seen[url] ?? 0) + 1;
      if (auth === "Bearer new-token") {
        return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ ok: url }) });
      }
      return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
    });

    const upload = api.upload("/upload", new File(["x"], "f.pdf"));
    const get = api.get("/protected");
    await new Promise((r) => setTimeout(r, 0));
    refresh.succeed("new-token");

    await expect(upload).resolves.toEqual({ ok: expect.stringContaining("/upload") });
    await expect(get).resolves.toEqual({ ok: expect.stringContaining("/protected") });
    expect(refreshCalls()).toHaveLength(1);
  });

  it("dois uploads com 401 ao mesmo tempo dividem o mesmo refresh", async () => {
    setAccessToken("old-token");
    const refresh = deferredRefresh();

    globalThis.fetch = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes("/auth/refresh")) return refresh.promise;
      const auth = (options?.headers as Record<string, string> | undefined)?.Authorization;
      if (auth === "Bearer new-token") {
        return Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ done: true }) });
      }
      return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
    });

    const first = api.upload("/upload", new File(["a"], "a.pdf"));
    const second = api.upload("/upload", new File(["b"], "b.pdf"));
    await new Promise((r) => setTimeout(r, 0));
    refresh.succeed("new-token");

    await expect(first).resolves.toEqual({ done: true });
    await expect(second).resolves.toEqual({ done: true });
    expect(refreshCalls()).toHaveLength(1);
  });

  it("tryRefresh chamado duas vezes em paralelo (StrictMode) faz uma só chamada", async () => {
    const { tryRefresh } = await import("@/lib/api");
    const refresh = deferredRefresh();
    globalThis.fetch = vi.fn().mockImplementation(() => refresh.promise);

    const a = tryRefresh();
    const b = tryRefresh();
    refresh.succeed("tok-1");

    await expect(a).resolves.toBe("tok-1");
    await expect(b).resolves.toBe("tok-1");
    expect(refreshCalls()).toHaveLength(1);

    // Terminado o refresh, o próximo volta a chamar o servidor.
    const again = deferredRefresh();
    globalThis.fetch = vi.fn().mockImplementation(() => again.promise);
    const c = tryRefresh();
    again.succeed("tok-2");
    await expect(c).resolves.toBe("tok-2");
    expect(refreshCalls()).toHaveLength(1);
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
    globalThis.fetch = mockFetch(200, {});

    await mod.api.get("/transactions");

    expect(globalThis.fetch).toHaveBeenCalledWith(expected, expect.anything());
  });
});
