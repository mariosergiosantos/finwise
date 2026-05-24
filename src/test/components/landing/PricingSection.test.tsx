import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PricingSection } from "@/components/landing/PricingSection";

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

  it("keeps plan CTAs pointing to auth", () => {
    render(
      <MemoryRouter>
        <PricingSection />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: /começar grátis/i })).toHaveAttribute("href", "/auth");
    expect(screen.getByRole("link", { name: /assinar pro/i })).toHaveAttribute("href", "/auth");
    expect(screen.getByRole("link", { name: /assinar família/i })).toHaveAttribute("href", "/auth");
  });
});
