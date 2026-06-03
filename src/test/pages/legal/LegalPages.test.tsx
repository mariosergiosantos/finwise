import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PrivacyPolicy from "@/pages/legal/PrivacyPolicy";
import TermsOfService from "@/pages/legal/TermsOfService";
import CookiePolicy from "@/pages/legal/CookiePolicy";

function renderPage(node: React.ReactElement) {
  return render(<MemoryRouter>{node}</MemoryRouter>);
}

describe("Páginas legais", () => {
  it("PrivacyPolicy renderiza título, encarregado e direitos do titular", () => {
    renderPage(<PrivacyPolicy />);
    expect(
      screen.getByRole("heading", { level: 1, name: /pol[ií]tica de privacidade/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /encarregado/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /seus direitos/i })).toBeInTheDocument();
  });

  it("TermsOfService renderiza título e seções principais", () => {
    renderPage(<TermsOfService />);
    expect(screen.getByRole("heading", { level: 1, name: /termos de uso/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /aceita[cç][aã]o/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /lei aplic[aá]vel/i })).toBeInTheDocument();
  });

  it("CookiePolicy renderiza título e categorias essenciais", () => {
    renderPage(<CookiePolicy />);
    expect(screen.getByRole("heading", { level: 1, name: /pol[ií]tica de cookies/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /essenciais/i })).toBeInTheDocument();
    expect(screen.getByText(/refresh_token/i)).toBeInTheDocument();
  });
});
