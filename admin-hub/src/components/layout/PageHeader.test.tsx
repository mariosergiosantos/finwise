import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PageHeader } from "@/components/layout/PageHeader";

describe("PageHeader", () => {
  it("mostra o título como h1, a descrição e as ações", () => {
    render(
      <PageHeader title="Planos" description="Catálogo à venda" actions={<button type="button">Novo plano</button>} />,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Planos" })).toBeInTheDocument();
    expect(screen.getByText("Catálogo à venda")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Novo plano" })).toBeInTheDocument();
  });

  it("funciona só com o título", () => {
    render(<PageHeader title="Auditoria" />);

    expect(screen.getByRole("heading", { level: 1, name: "Auditoria" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
