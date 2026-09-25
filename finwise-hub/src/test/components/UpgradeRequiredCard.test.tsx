import { describe, it, expect } from "vitest";
import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";

function renderCard(props: Partial<ComponentProps<typeof UpgradeRequiredCard>> = {}) {
  return render(
    <MemoryRouter>
      <UpgradeRequiredCard
        title="Investimentos disponíveis nos planos pagos"
        description="Faça upgrade para cadastrar investimentos."
        {...props}
      />
    </MemoryRouter>,
  );
}

describe("UpgradeRequiredCard", () => {
  it("mostra título, descrição e o link para os planos", () => {
    renderCard();

    expect(screen.getByRole("heading", { name: "Investimentos disponíveis nos planos pagos" })).toBeInTheDocument();
    expect(screen.getByText("Faça upgrade para cadastrar investimentos.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver planos e fazer upgrade" })).toHaveAttribute("href", "/settings?tab=plan");
  });

  it("na versão compacta vira um card de resumo com link curto", () => {
    renderCard({ compact: true, title: "Investimentos", description: "Disponível no plano Pro" });

    expect(screen.getByText("Investimentos")).toBeInTheDocument();
    expect(screen.getByText("Disponível no plano Pro")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver planos" })).toHaveAttribute("href", "/settings?tab=plan");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });
});
