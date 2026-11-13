import { describe, it, expect } from "vitest";
import { chartTheme, foldBreakdown, formatAxisValue, OTHERS_LABEL, seriesColor } from "@/lib/chart-theme";

describe("chart-theme", () => {
  it("expõe 8 cores de série distintas, todas vindas de tokens CSS", () => {
    expect(chartTheme.series).toHaveLength(8);
    expect(new Set(chartTheme.series).size).toBe(8);
    chartTheme.series.forEach((color) => expect(color).toMatch(/^hsl\(var\(--chart-\d\)\)$/));
  });

  it("seriesColor atribui em ordem e não recicla além da paleta", () => {
    expect(seriesColor(0)).toBe(chartTheme.series[0]);
    expect(seriesColor(3)).toBe(chartTheme.series[3]);
    expect(seriesColor(8)).toBe(chartTheme.series[7]);
    expect(seriesColor(42)).toBe(chartTheme.series[7]);
    expect(seriesColor(-1)).toBe(chartTheme.series[0]);
  });

  it("formatAxisValue não arredonda marcas intermediárias", () => {
    expect(formatAxisValue(0)).toBe("0");
    expect(formatAxisValue(500)).toBe("500");
    expect(formatAxisValue(2500)).toBe("2,5k");
    expect(formatAxisValue(10000)).toBe("10k");
    expect(formatAxisValue(-7500)).toBe("-7,5k");
  });

  it("foldBreakdown ordena, descarta zerados e só agrupa quando passa da paleta", () => {
    expect(foldBreakdown([{ name: "A", value: 1 }, { name: "B", value: 0 }, { name: "C", value: 5 }])).toEqual([
      { name: "C", value: 5 },
      { name: "A", value: 1 },
    ]);

    const folded = foldBreakdown(
      [1, 2, 3, 4].map((v) => ({ name: `X${v}`, value: v })),
      3,
    );
    expect(folded).toEqual([
      { name: "X4", value: 4 },
      { name: "X3", value: 3 },
      { name: OTHERS_LABEL, value: 3 },
    ]);
  });
});
