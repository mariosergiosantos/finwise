import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { CookieBanner } from "@/components/consent/CookieBanner";
import { CONSENT_STORAGE_KEY } from "@/hooks/useConsent";

function renderBanner() {
  return render(
    <MemoryRouter>
      <CookieBanner />
    </MemoryRouter>
  );
}

beforeEach(() => {
  localStorage.clear();
});

describe("CookieBanner", () => {
  it("aparece quando ainda não há decisão registrada", () => {
    renderBanner();
    expect(screen.getByRole("dialog", { name: /aviso de cookies/i })).toBeInTheDocument();
  });

  it("não aparece quando consentimento já foi decidido", () => {
    localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        decidedAt: "2026-05-14T00:00:00.000Z",
        essential: true,
        functional: false,
        analytics: false,
      })
    );

    renderBanner();
    expect(screen.queryByRole("dialog", { name: /aviso de cookies/i })).not.toBeInTheDocument();
  });

  it("aceitar todos persiste functional+analytics como true", async () => {
    renderBanner();

    await userEvent.click(screen.getByRole("button", { name: /aceitar todos/i }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: /aviso de cookies/i })).not.toBeInTheDocument()
    );

    const stored = JSON.parse(localStorage.getItem(CONSENT_STORAGE_KEY)!);
    expect(stored.functional).toBe(true);
    expect(stored.analytics).toBe(true);
  });

  it("rejeitar opcionais persiste ambos como false", async () => {
    renderBanner();

    await userEvent.click(screen.getByRole("button", { name: /rejeitar opcionais/i }));

    const stored = JSON.parse(localStorage.getItem(CONSENT_STORAGE_KEY)!);
    expect(stored.functional).toBe(false);
    expect(stored.analytics).toBe(false);
  });

  it("personalizar abre o diálogo de preferências", async () => {
    renderBanner();

    await userEvent.click(screen.getByRole("button", { name: /personalizar/i }));

    expect(await screen.findByRole("dialog", { name: /prefer[eê]ncias de cookies/i })).toBeInTheDocument();
  });
});
