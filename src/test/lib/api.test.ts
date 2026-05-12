import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Must import after setting up mocks
let api: typeof import("@/lib/api")["api"];

function mockFetch(status: number, body: unknown, ok?: boolean) {
  return vi.fn().mockResolvedValue({
    status,
    ok: ok ?? (status >= 200 && status < 300),
    json: () => Promise.resolve(body),
  });
}

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  ({ api } = await import("@/lib/api"));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("api.get", () => {
  it("sends GET with Authorization header when token exists", async () => {
    localStorage.setItem("finwise-token", "test-token");
    global.fetch = mockFetch(200, { id: 1 });

    const result = await api.get("/test");

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/test"),
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer test-token" }),
      })
    );
    expect(result).toEqual({ id: 1 });
  });

  it("sends GET without Authorization header when no token", async () => {
    global.fetch = mockFetch(200, { data: "ok" });

    await api.get("/test");

    const [, options] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(options.headers?.Authorization).toBeUndefined();
  });

  it("returns empty object for 204 No Content", async () => {
    global.fetch = vi.fn().mockResolvedValue({ status: 204, ok: true, json: () => Promise.resolve(null) });

    const result = await api.get("/test");
    expect(result).toEqual({});
  });

  it("throws with API error message on non-ok response", async () => {
    global.fetch = mockFetch(400, { message: "Bad request" }, false);

    await expect(api.get("/test")).rejects.toThrow("Bad request");
  });
});

describe("api.post", () => {
  it("sends POST with JSON body", async () => {
    global.fetch = mockFetch(201, { id: 42 });

    await api.post("/items", { name: "test" });

    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ name: "test" }),
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      })
    );
  });
});

describe("api.put", () => {
  it("sends PUT with JSON body", async () => {
    global.fetch = mockFetch(200, { updated: true });

    await api.put("/items/1", { name: "updated" });

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/items/1"),
      expect.objectContaining({ method: "PUT" })
    );
  });
});

describe("api.delete", () => {
  it("sends DELETE request", async () => {
    global.fetch = mockFetch(200, {});

    await api.delete("/items/1");

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/items/1"),
      expect.objectContaining({ method: "DELETE" })
    );
  });
});

describe("api — 401 token refresh", () => {
  it("retries request with new token after successful refresh", async () => {
    localStorage.setItem("finwise-token", "old-token");
    localStorage.setItem("finwise-refresh-token", "refresh-token");

    let callCount = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/auth/refresh")) {
        return Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ token: "new-token", refreshToken: "new-refresh" }),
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
    expect(localStorage.getItem("finwise-token")).toBe("new-token");
  });

  it("dispatches auth:logout event and throws when refresh fails", async () => {
    localStorage.setItem("finwise-token", "old-token");
    localStorage.setItem("finwise-refresh-token", "refresh-token");

    const logoutSpy = vi.fn();
    window.addEventListener("auth:logout", logoutSpy);

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/auth/refresh")) {
        return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
    });

    await expect(api.get("/protected")).rejects.toThrow("Sessão expirada");
    expect(logoutSpy).toHaveBeenCalled();
    expect(localStorage.getItem("finwise-token")).toBeNull();

    window.removeEventListener("auth:logout", logoutSpy);
  });

  it("queues concurrent requests while a refresh is already running", async () => {
    localStorage.setItem("finwise-token", "old-token");
    localStorage.setItem("finwise-refresh-token", "refresh-token");

    let refreshResolver: ((value: unknown) => void) | null = null;
    const refreshPromise = new Promise((resolve) => {
      refreshResolver = resolve;
    });

    let protectedCalls = 0;
    global.fetch = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes("/auth/refresh")) {
        return refreshPromise;
      }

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
      json: () => Promise.resolve({ token: "new-token", refreshToken: "new-refresh" }),
    });

    await expect(firstRequest).resolves.toEqual({ data: "retried" });
    await expect(secondRequest).resolves.toEqual({ data: "retried" });
    expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => String(url).includes("/auth/refresh"))).toHaveLength(1);
  });
});

describe("api.upload", () => {
  it("sends FormData POST without Content-Type header", async () => {
    localStorage.setItem("finwise-token", "tok");
    global.fetch = mockFetch(200, { parsed: [] });

    const file = new File(["content"], "test.pdf", { type: "application/pdf" });
    await api.upload("/upload", file);

    const [, options] = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(options.method).toBe("POST");
    expect(options.body).toBeInstanceOf(FormData);
    expect(options.headers?.["Content-Type"]).toBeUndefined();
    expect(options.headers?.Authorization).toBe("Bearer tok");
  });

  it("dispatches auth:logout when upload returns 401 and refresh fails", async () => {
    localStorage.setItem("finwise-token", "tok");
    localStorage.setItem("finwise-refresh-token", "ref");

    const logoutSpy = vi.fn();
    window.addEventListener("auth:logout", logoutSpy);

    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/auth/refresh")) {
        return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
    });

    const file = new File(["data"], "file.pdf");
    await expect(api.upload("/upload", file)).rejects.toThrow("Sessão expirada");
    expect(logoutSpy).toHaveBeenCalled();

    window.removeEventListener("auth:logout", logoutSpy);
  });

  it("retries upload with a refreshed token", async () => {
    localStorage.setItem("finwise-token", "old-token");
    localStorage.setItem("finwise-refresh-token", "refresh-token");

    let uploadAttempt = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/auth/refresh")) {
        return Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ token: "new-token", refreshToken: "new-refresh" }),
        });
      }

      uploadAttempt += 1;
      if (uploadAttempt === 1) {
        return Promise.resolve({ status: 401, ok: false, json: () => Promise.resolve({}) });
      }

      return Promise.resolve({
        status: 200,
        ok: true,
        json: () => Promise.resolve({ uploaded: true }),
      });
    });

    const file = new File(["data"], "file.pdf");
    await expect(api.upload("/upload", file)).resolves.toEqual({ uploaded: true });

    const calls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[2][1]?.headers).toEqual({ Authorization: "Bearer new-token" });
  });
});
