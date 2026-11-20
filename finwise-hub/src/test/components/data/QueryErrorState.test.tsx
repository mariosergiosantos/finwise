import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryErrorState } from "@/components/data/QueryErrorState";

describe("QueryErrorState", () => {
  it("diz que não foi possível carregar e oferece tentar de novo", async () => {
    const onRetry = vi.fn();
    render(<QueryErrorState onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar/i);
    await userEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("aceita um título próprio e uma descrição", () => {
    render(<QueryErrorState title="Não foi possível carregar os orçamentos" description="Seus dados estão salvos." onRetry={vi.fn()} />);

    expect(screen.getByText("Não foi possível carregar os orçamentos")).toBeInTheDocument();
    expect(screen.getByText("Seus dados estão salvos.")).toBeInTheDocument();
  });

  it("desabilita o botão enquanto tenta de novo", () => {
    render(<QueryErrorState onRetry={vi.fn()} retrying />);

    expect(screen.getByRole("button", { name: /tentando/i })).toBeDisabled();
  });
});
