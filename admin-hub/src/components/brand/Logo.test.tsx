import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Logo } from "@/components/brand/Logo";

describe("Logo", () => {
  it("versão completa mostra o monograma e o nome", () => {
    const { container } = render(<Logo />);

    expect(screen.getByText("FinWise")).toBeInTheDocument();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("versão só monograma é acessível pelo nome, sem texto visível", () => {
    render(<Logo variant="mark" />);

    expect(screen.getByRole("img", { name: "FinWise" })).toBeInTheDocument();
    expect(screen.queryByText("FinWise")).not.toBeInTheDocument();
  });

  it("aceita a cor do monograma de fora (ex.: cor de ambiente do admin)", () => {
    const { container } = render(<Logo markClassName="text-environment" />);

    expect(container.querySelector("svg")).toHaveClass("text-environment");
  });
});
