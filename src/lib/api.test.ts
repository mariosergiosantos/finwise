import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();
const dispatchEventSpy = vi.spyOn(window, "dispatchEvent");

vi.stubGlobal("fetch", fetchMock);

describe("api", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    dispatchEventSpy.mockClear();
    localStorage.clear();
    vi.resetModules();
  });

  it("sends auth headers and parses json responses", async () => {
    localStorage.setItem("admin-token", "access-token");
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ ok: true }),
    });
    const { api } = await import("./api");

    await expect(api.get("/plans")).resolves.toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4001/plans",
      expect.objectContaining({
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

  it("refreshes the token once and retries the original request", async () => {
    localStorage.setItem("admin-token", "old-token");
    localStorage.setItem("admin-refresh-token", "refresh-token");
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ accessToken: "new-token", refreshToken: "new-refresh" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ data: [] }),
      });
    const { api } = await import("./api");

    await expect(api.get("/plans")).resolves.toEqual({ data: [] });

    expect(localStorage.getItem("admin-token")).toBe("new-token");
    expect(localStorage.getItem("admin-refresh-token")).toBe("new-refresh");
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
    localStorage.setItem("admin-token", "old-token");
    localStorage.setItem("admin-refresh-token", "refresh-token");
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
    expect(localStorage.getItem("admin-token")).toBe("queued-token");
  });

  it("clears auth storage and emits logout when refresh fails", async () => {
    localStorage.setItem("admin-token", "old-token");
    localStorage.setItem("admin-refresh-token", "refresh-token");
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({ message: "refresh failed" }) });
    const { api } = await import("./api");

    await expect(api.get("/plans")).rejects.toThrow(/expirada/i);

    expect(localStorage.getItem("admin-token")).toBeNull();
    expect(localStorage.getItem("admin-refresh-token")).toBeNull();
    expect(dispatchEventSpy).toHaveBeenCalledWith(expect.objectContaining({ type: "admin-auth:logout" }));
  });
});
