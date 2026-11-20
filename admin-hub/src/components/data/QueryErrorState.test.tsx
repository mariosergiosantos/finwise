import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryErrorState } from "./QueryErrorState";

describe("QueryErrorState", () => {
  // Sem isso, API fora do ar aparecia como lista vazia ou carregando para sempre.
  it("avisa que não deu para carregar e oferece tentar de novo", async () => {
    const retry = vi.fn();
    render(<QueryErrorState what="os planos" onRetry={retry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar os planos.");
    await userEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("sem onRetry não mostra o botão", () => {
    render(<QueryErrorState what="o log" />);

    expect(screen.queryByRole("button")).toBeNull();
  });
});
