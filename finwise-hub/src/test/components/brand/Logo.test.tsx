import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Logo, LogoMark } from "@/components/brand/Logo";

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

describe("LogoMark", () => {
  it("é o monograma fw em traço único, que herda a cor por currentColor", () => {
    const { container } = render(<LogoMark />);
    const svg = container.querySelector("svg")!;

    expect(svg).toHaveAttribute("viewBox", "0 0 48 48");
    expect(svg).toHaveAttribute("stroke", "currentColor");
    expect(svg).toHaveAttribute("fill", "none");
    expect(svg).toHaveAttribute("stroke-linecap", "round");
    expect(svg).toHaveAttribute("focusable", "false");
    expect(svg.querySelectorAll("path")).toHaveLength(2);
    expect(svg.querySelector("rect")).toBeNull();
  });

  it("repassa a classe de tamanho e cor", () => {
    const { container } = render(<LogoMark className="h-5 w-5 text-primary" />);

    expect(container.querySelector("svg")).toHaveClass("h-5", "w-5", "text-primary");
  });
});
