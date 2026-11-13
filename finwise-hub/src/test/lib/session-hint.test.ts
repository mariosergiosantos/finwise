import { afterEach, describe, expect, it, vi } from "vitest";
import { hasSessionHint, SESSION_HINT_KEY, setSessionHint } from "@/lib/session-hint";

describe("session-hint", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("grava, lê e apaga o indício", () => {
    expect(hasSessionHint()).toBe(false);
    setSessionHint(true);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
    expect(hasSessionHint()).toBe(true);
    setSessionHint(false);
    expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
    expect(hasSessionHint()).toBe(false);
  });

  it("não quebra quando o armazenamento está bloqueado", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(hasSessionHint()).toBe(false);
    expect(() => setSessionHint(true)).not.toThrow();
  });
});
