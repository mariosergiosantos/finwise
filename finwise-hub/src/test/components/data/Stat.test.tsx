import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Wallet } from "lucide-react";
import { Stat, StatRow } from "@/components/data/Stat";

describe("Stat", () => {
  it("mostra rótulo, valor e contexto", () => {
    render(<Stat label="Em conta" value="R$ 1.200,00" hint="2 contas" />);

    expect(screen.getByText("Em conta")).toBeInTheDocument();
    expect(screen.getByText("R$ 1.200,00")).toBeInTheDocument();
    expect(screen.getByText("2 contas")).toBeInTheDocument();
  });

  it("no tamanho hero o valor é maior que no padrão", () => {
    render(
      <>
        <Stat size="hero" label="Patrimônio" value="R$ 10" />
        <Stat label="Dívidas" value="R$ 5" />
      </>,
    );

    expect(screen.getByText("R$ 10")).toHaveClass("text-4xl");
    expect(screen.getByText("R$ 5")).toHaveClass("text-xl");
  });

  it("aplica cor apenas quando o valor tem sentido financeiro", () => {
    render(
      <>
        <Stat label="Neutro" value="R$ 1" />
        <Stat label="Entrou" value="R$ 2" tone="positive" />
        <Stat label="Saiu" value="R$ 3" tone="negative" />
      </>,
    );

    expect(screen.getByText("R$ 1")).toHaveClass("text-foreground");
    expect(screen.getByText("R$ 2")).toHaveClass("text-positive");
    expect(screen.getByText("R$ 3")).toHaveClass("text-negative");
  });

  it("mostra o ícone discreto nas métricas de apoio, mas não no número principal", () => {
    const { container, rerender } = render(<Stat label="Em conta" value="R$ 1" icon={Wallet} />);
    expect(container.querySelector("svg.lucide-wallet")).not.toBeNull();

    rerender(<Stat size="hero" label="Patrimônio" value="R$ 1" icon={Wallet} />);
    expect(container.querySelector("svg.lucide-wallet")).toBeNull();
  });

  it("enquanto carrega esconde valor e contexto, mas mantém o rótulo", () => {
    const { container } = render(<Stat label="Em conta" value="R$ 1.200,00" hint="2 contas" loading />);

    expect(screen.getByText("Em conta")).toBeInTheDocument();
    expect(screen.queryByText("R$ 1.200,00")).not.toBeInTheDocument();
    expect(screen.queryByText("2 contas")).not.toBeInTheDocument();
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
  });
});

describe("StatRow", () => {
  it("renderiza cada métrica e separa as seguintes com divisória", () => {
    render(
      <StatRow>
        <Stat label="A" value="1" />
        <Stat label="B" value="2" />
        {null}
        <Stat label="C" value="3" />
      </StatRow>,
    );

    const cells = ["A", "B", "C"].map((label) => screen.getByText(label).parentElement!.parentElement!);
    expect(cells[0]).not.toHaveClass("sm:border-l");
    expect(cells[1]).toHaveClass("sm:border-l");
    expect(cells[2]).toHaveClass("sm:border-l");
  });
});
