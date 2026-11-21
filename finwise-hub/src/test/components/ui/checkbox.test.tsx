import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Checkbox } from "@/components/ui/checkbox";

describe("Checkbox", () => {
  it("marcada mostra o sinal de check", () => {
    const { container } = render(<Checkbox checked aria-label="x" />);
    expect(container.querySelector(".lucide-check")).not.toBeNull();
    expect(container.querySelector(".lucide-minus")).toBeNull();
  });

  // Seleção parcial (ex.: "selecionar todas" com só algumas marcadas) mostrava um ✓, como se tudo estivesse marcado.
  it("indeterminada mostra um traço, não o check", () => {
    const { container } = render(<Checkbox checked="indeterminate" aria-label="x" />);
    expect(screen.getByRole("checkbox", { name: "x" })).toHaveAttribute("aria-checked", "mixed");
    expect(container.querySelector(".lucide-minus")).not.toBeNull();
    expect(container.querySelector(".lucide-check")).toBeNull();
  });
});
