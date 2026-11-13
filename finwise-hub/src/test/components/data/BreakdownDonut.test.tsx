import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { BreakdownDonut } from "@/components/data/BreakdownDonut";

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null,
  Tooltip: () => null,
}));

const brl = (value: number) => `R$ ${value}`;

describe("BreakdownDonut", () => {
  it("mostra nome, valor e percentual de cada fatia, do maior para o menor", () => {
    render(
      <BreakdownDonut
        label="Gastos por categoria"
        formatValue={brl}
        data={[
          { name: "Lazer", value: 250 },
          { name: "Moradia", value: 750 },
        ]}
      />,
    );

    const items = within(screen.getByRole("list", { name: "Gastos por categoria" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Moradia");
    expect(items[0]).toHaveTextContent("R$ 750");
    expect(items[0]).toHaveTextContent("75%");
    expect(items[1]).toHaveTextContent("Lazer");
    expect(items[1]).toHaveTextContent("25%");
  });

  it("agrupa o excedente da paleta em 'Outros' em vez de repetir cores", () => {
    const data = Array.from({ length: 10 }, (_, i) => ({ name: `C${i}`, value: 100 - i }));
    render(<BreakdownDonut label="Composição" formatValue={brl} data={data} />);

    const items = within(screen.getByRole("list", { name: "Composição" })).getAllByRole("listitem");
    expect(items).toHaveLength(8);
    // C7, C8 e C9 (93 + 92 + 91) viram uma fatia só.
    expect(items[7]).toHaveTextContent("Outros");
    expect(items[7]).toHaveTextContent("R$ 276");
  });
});
