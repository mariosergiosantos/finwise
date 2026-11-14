import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PricingSection } from "@/components/landing/PricingSection";

// Sem dados da API, a seção cai para os planos estáticos — é exatamente o que
// estes testes verificam, então evitamos exigir um QueryClientProvider.
vi.mock("@/hooks/useBillingPlans", async (importActual) => {
  const actual = await importActual<typeof import("@/hooks/useBillingPlans")>();
  return { ...actual, useBillingPlans: () => ({ data: undefined }) };
});

describe("PricingSection", () => {
  it("shows upgrade arguments for paid plans", () => {
    render(
      <MemoryRouter>
        <PricingSection />
      </MemoryRouter>,
    );

    expect(screen.getAllByText(/vantagens do upgrade/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/importe pdf e csv sem digit/i)).toBeInTheDocument();
    expect(screen.getByText(/adicione at/i)).toBeInTheDocument();
  });

  it("leva o plano escolhido no link de cadastro (o Gratuito não leva)", () => {
    render(
      <MemoryRouter>
        <PricingSection />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: /começar grátis/i })).toHaveAttribute("href", "/auth?tab=register");
    expect(screen.getByRole("link", { name: /assinar pro/i })).toHaveAttribute("href", "/auth?tab=register&plan=pro");
    expect(screen.getByRole("link", { name: /assinar família/i })).toHaveAttribute("href", "/auth?tab=register&plan=family");
  });

  it("avisa nos planos pagos que dá para testar 7 dias sem cartão", () => {
    render(
      <MemoryRouter>
        <PricingSection />
      </MemoryRouter>,
    );

    // Pro e Família; o Gratuito não tem teste.
    expect(screen.getAllByText("Ou teste 7 dias grátis depois de criar a conta, sem cartão.")).toHaveLength(2);
  });
});
