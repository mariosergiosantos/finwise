import { describe, it, expect } from "vitest";
import { chartTheme, formatAxisValue, seriesColor } from "@/lib/chart-theme";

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
});
