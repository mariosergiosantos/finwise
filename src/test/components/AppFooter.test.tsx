import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AppFooter } from "@/components/AppFooter";
import { CONSENT_OPEN_EVENT } from "@/hooks/useConsent";

beforeEach(() => {
  localStorage.clear();
});

describe("AppFooter", () => {
  it("renderiza links institucionais", () => {
    render(
      <MemoryRouter>
        <AppFooter />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /pol[ií]tica de privacidade/i })).toHaveAttribute(
      "href",
      "/privacidade"
    );
    expect(screen.getByRole("link", { name: /termos de uso/i })).toHaveAttribute("href", "/termos");
    expect(screen.getByRole("link", { name: /pol[ií]tica de cookies/i })).toHaveAttribute("href", "/cookies");
  });

  it("dispara consent:open ao clicar em Preferências de cookies", async () => {
    render(
      <MemoryRouter>
        <AppFooter />
      </MemoryRouter>
    );

    let fired = false;
    const handler = () => {
      fired = true;
    };
    window.addEventListener(CONSENT_OPEN_EVENT, handler);

    await userEvent.click(screen.getByRole("button", { name: /prefer[eê]ncias de cookies/i }));

    window.removeEventListener(CONSENT_OPEN_EVENT, handler);
    expect(fired).toBe(true);
  });
});
