import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MonthNavigator } from "@/components/data/MonthNavigator";
import { currentPeriod, previousPeriod, FIRST_SELECTABLE_YEAR } from "@/lib/period";

describe("MonthNavigator", () => {
  it("mostra o mês e, no mês atual, não deixa avançar nem oferece 'Mês atual'", () => {
    render(<MonthNavigator period={currentPeriod()} onChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Mês atual" })).not.toBeInTheDocument();
  });

  it("volta um mês", async () => {
    const onChange = vi.fn();
    const period = currentPeriod();
    render(<MonthNavigator period={period} onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: "Mês anterior" }));

    expect(onChange).toHaveBeenCalledWith(previousPeriod(period));
  });

  it("num mês passado, avança, e o atalho volta direto ao mês atual", async () => {
    const onChange = vi.fn();
    render(<MonthNavigator period={{ month: 3, year: 2020 }} onChange={onChange} />);

    expect(screen.getByText("Março de 2020")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(onChange).toHaveBeenLastCalledWith({ month: 4, year: 2020 });

    await userEvent.click(screen.getByRole("button", { name: "Mês atual" }));
    expect(onChange).toHaveBeenLastCalledWith(currentPeriod());
  });
});

describe("MonthNavigator — limites e modo ano", () => {
  it("não deixa voltar antes do primeiro mês do produto", () => {
    render(<MonthNavigator period={{ month: 1, year: FIRST_SELECTABLE_YEAR }} onChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Mês anterior" })).toBeDisabled();
  });

  it("em modo ano mostra o ano e anda de ano em ano", async () => {
    const onChange = vi.fn();
    render(<MonthNavigator period={{ month: 3, year: 2025 }} onChange={onChange} yearMode />);

    expect(screen.getByText("Ano de 2025")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ano anterior" }));
    expect(onChange).toHaveBeenLastCalledWith({ month: 3, year: 2024 });
    await userEvent.click(screen.getByRole("button", { name: "Próximo ano" }));
    expect(onChange).toHaveBeenLastCalledWith({ month: 3, year: 2026 });
  });

  it("em modo ano, no ano atual não deixa avançar", () => {
    render(<MonthNavigator period={currentPeriod()} onChange={vi.fn()} yearMode />);

    expect(screen.getByRole("button", { name: "Próximo ano" })).toBeDisabled();
  });
});
