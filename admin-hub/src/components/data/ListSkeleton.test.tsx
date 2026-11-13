import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ListSkeleton } from "@/components/data/ListSkeleton";

describe("ListSkeleton", () => {
  it("anuncia o carregamento para leitores de tela e desenha as linhas", () => {
    const { container } = render(<ListSkeleton rows={3} />);

    expect(screen.getByRole("status")).toHaveTextContent("Carregando...");
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(3);
  });

  it("usa 5 linhas por padrão", () => {
    const { container } = render(<ListSkeleton />);

    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(5);
  });
});
