import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  useConsent,
  CONSENT_STORAGE_KEY,
  CONSENT_VERSION,
  CONSENT_CHANGED_EVENT,
  CONSENT_OPEN_EVENT,
} from "@/hooks/useConsent";

beforeEach(() => {
  localStorage.clear();
});

describe("useConsent — leitura inicial", () => {
  it("retorna hasDecided=false quando não há registro", () => {
    const { result } = renderHook(() => useConsent());
    expect(result.current.hasDecided).toBe(false);
    expect(result.current.consent).toBeNull();
  });

  it("lê estado existente do localStorage", () => {
    localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify({
        version: CONSENT_VERSION,
        decidedAt: "2026-05-14T00:00:00.000Z",
        essential: true,
        functional: true,
        analytics: false,
      })
    );

    const { result } = renderHook(() => useConsent());
    expect(result.current.hasDecided).toBe(true);
    expect(result.current.consent?.functional).toBe(true);
    expect(result.current.consent?.analytics).toBe(false);
  });

  it("ignora estado de versão diferente", () => {
    localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify({
        version: 999,
        decidedAt: "2026-05-14T00:00:00.000Z",
        essential: true,
        functional: true,
        analytics: true,
      })
    );

    const { result } = renderHook(() => useConsent());
    expect(result.current.consent).toBeNull();
  });

  it("trata JSON corrompido como sem decisão", () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, "{not-json");
    const { result } = renderHook(() => useConsent());
    expect(result.current.consent).toBeNull();
  });
});

describe("useConsent — ações", () => {
  it("acceptAll grava ambos como true", () => {
    const { result } = renderHook(() => useConsent());

    act(() => result.current.acceptAll());

    expect(result.current.consent?.functional).toBe(true);
    expect(result.current.consent?.analytics).toBe(true);
    expect(result.current.consent?.essential).toBe(true);

    const stored = JSON.parse(localStorage.getItem(CONSENT_STORAGE_KEY)!);
    expect(stored.functional).toBe(true);
    expect(stored.analytics).toBe(true);
  });

  it("rejectAll grava ambos opcionais como false", () => {
    const { result } = renderHook(() => useConsent());

    act(() => result.current.rejectAll());

    expect(result.current.consent?.functional).toBe(false);
    expect(result.current.consent?.analytics).toBe(false);
    expect(result.current.hasDecided).toBe(true);
  });

  it("accept aceita escolha parcial", () => {
    const { result } = renderHook(() => useConsent());

    act(() => result.current.accept({ functional: true, analytics: false }));

    expect(result.current.consent?.functional).toBe(true);
    expect(result.current.consent?.analytics).toBe(false);
  });

  it("dispara evento consent:changed ao salvar", () => {
    const { result } = renderHook(() => useConsent());
    let fired = false;
    const handler = () => {
      fired = true;
    };
    window.addEventListener(CONSENT_CHANGED_EVENT, handler);

    act(() => result.current.acceptAll());

    window.removeEventListener(CONSENT_CHANGED_EVENT, handler);
    expect(fired).toBe(true);
  });

  it("open dispara consent:open", () => {
    const { result } = renderHook(() => useConsent());
    let fired = false;
    const handler = () => {
      fired = true;
    };
    window.addEventListener(CONSENT_OPEN_EVENT, handler);

    act(() => result.current.open());

    window.removeEventListener(CONSENT_OPEN_EVENT, handler);
    expect(fired).toBe(true);
  });
});
