import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { EmptyState } from "@/components/data/EmptyState";

describe("EmptyState", () => {
  it("mostra título, descrição e a ação que resolve o vazio", () => {
    render(
      <EmptyState
        title="Nenhum orçamento definido"
        description="Defina limites por categoria."
        action={<button type="button">Criar orçamento</button>}
      />,
    );

    expect(screen.getByText("Nenhum orçamento definido")).toBeInTheDocument();
    expect(screen.getByText("Defina limites por categoria.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Criar orçamento" })).toBeInTheDocument();
  });

  it("funciona só com o título", () => {
    render(<EmptyState title="Nada por aqui" />);

    expect(screen.getByText("Nada por aqui")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
