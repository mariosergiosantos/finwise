import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PaginationBar } from "@/components/data/PaginationBar";

describe("PaginationBar", () => {
  it("muda de página pelos controles e pelos números", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(<PaginationBar page={2} limit={10} total={45} onPageChange={onPageChange} onLimitChange={vi.fn()} />);

    await user.click(screen.getByLabelText("Go to next page"));
    await user.click(screen.getByLabelText("Página 4"));

    expect(onPageChange).toHaveBeenNthCalledWith(1, 3);
    expect(onPageChange).toHaveBeenNthCalledWith(2, 4);
  });

  it("troca o limite de itens por página", async () => {
    const user = userEvent.setup();
    const onLimitChange = vi.fn();
    render(<PaginationBar page={1} limit={10} total={45} onPageChange={vi.fn()} onLimitChange={onLimitChange} />);

    await user.click(screen.getByRole("combobox", { name: "Itens por página" }));
    await user.click(await screen.findByRole("option", { name: "20 / pág" }));

    expect(onLimitChange).toHaveBeenCalledWith(20);
  });

  it("desabilita anterior e próxima nos extremos", () => {
    const { rerender } = render(<PaginationBar page={1} limit={10} total={25} onPageChange={vi.fn()} onLimitChange={vi.fn()} />);

    expect(screen.getByLabelText("Go to previous page")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByLabelText("Go to next page")).toHaveAttribute("aria-disabled", "false");

    rerender(<PaginationBar page={3} limit={10} total={25} onPageChange={vi.fn()} onLimitChange={vi.fn()} />);
    expect(screen.getByLabelText("Go to previous page")).toHaveAttribute("aria-disabled", "false");
    expect(screen.getByLabelText("Go to next page")).toHaveAttribute("aria-disabled", "true");
  });

  it("mostra resumo legível e layout que pode encolher e quebrar no mobile", () => {
    render(<PaginationBar page={2} limit={10} total={25} onPageChange={vi.fn()} onLimitChange={vi.fn()} />);

    expect(screen.getByText("Mostrando 11 a 20 de 25")).toBeInTheDocument();
    const bar = screen.getByText("Mostrando 11 a 20 de 25").parentElement?.parentElement;
    expect(bar).toHaveClass("w-full", "min-w-0", "flex-col", "gap-3", "sm:flex-row", "sm:items-center", "sm:justify-between");
    expect(screen.getByRole("navigation", { name: "pagination" })).toHaveClass("w-full", "max-w-full");
    expect(screen.getByRole("navigation", { name: "pagination" }).querySelector("ul")).toHaveClass("flex-wrap", "justify-center");
  });

  it("mantém o resumo zerado quando não há itens", () => {
    render(<PaginationBar page={1} limit={10} total={0} onPageChange={vi.fn()} onLimitChange={vi.fn()} />);
    expect(screen.getByText("Mostrando 0 a 0 de 0")).toBeInTheDocument();
    expect(screen.getByLabelText("Go to next page")).toHaveAttribute("aria-disabled", "true");
  });
});
