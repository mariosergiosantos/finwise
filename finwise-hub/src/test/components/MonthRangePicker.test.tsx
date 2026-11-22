import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MonthRangePicker } from "@/components/data/MonthRangePicker";

const pick = async (name: RegExp, option: string) => {
  await userEvent.click(screen.getByRole("combobox", { name }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
};

describe("MonthRangePicker", () => {
  beforeEach(() => {
    // Só a data: o userEvent precisa dos timers reais. Hoje = 20/11/2026.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20));
  });
  afterEach(() => vi.useRealTimers());

  const open = async () => userEvent.click(screen.getByRole("button", { name: /Período/ }));

  it("fica fechado até clicar em Período e abre com o mês atual da tela nos dois lados", async () => {
    render(<MonthRangePicker start={{ month: 9, year: 2026 }} onApply={vi.fn()} />);

    expect(screen.queryByRole("combobox", { name: /Mês inicial/ })).not.toBeInTheDocument();
    await open();

    expect(screen.getByRole("combobox", { name: /Mês inicial/ })).toHaveTextContent("Setembro");
    expect(screen.getByRole("combobox", { name: /Ano inicial/ })).toHaveTextContent("2026");
    expect(screen.getByRole("combobox", { name: /Mês final/ })).toHaveTextContent("Setembro");
    expect(screen.getByRole("combobox", { name: /Ano final/ })).toHaveTextContent("2026");
  });

  it("com um período ativo, abre com o início e o fim dele", async () => {
    render(<MonthRangePicker start={{ month: 1, year: 2026 }} end={{ month: 3, year: 2026 }} onApply={vi.fn()} />);
    await open();

    expect(screen.getByRole("combobox", { name: /Mês inicial/ })).toHaveTextContent("Janeiro");
    expect(screen.getByRole("combobox", { name: /Mês final/ })).toHaveTextContent("Março");
  });

  it("aplica de janeiro de 2026 a março de 2026 e fecha", async () => {
    const onApply = vi.fn();
    render(<MonthRangePicker start={{ month: 11, year: 2026 }} onApply={onApply} />);
    await open();

    await pick(/Mês inicial/, "Janeiro");
    await pick(/Mês final/, "Março");
    await userEvent.click(screen.getByRole("button", { name: "Aplicar" }));

    expect(onApply).toHaveBeenCalledWith({ month: 1, year: 2026 }, { month: 3, year: 2026 });
    expect(screen.queryByRole("combobox", { name: /Mês inicial/ })).not.toBeInTheDocument();
  });

  it("aceita um período que cruza o ano", async () => {
    const onApply = vi.fn();
    render(<MonthRangePicker start={{ month: 11, year: 2026 }} onApply={onApply} />);
    await open();

    await pick(/Ano inicial/, "2025");
    await pick(/Mês inicial/, "Novembro");
    await pick(/Mês final/, "Fevereiro");
    await userEvent.click(screen.getByRole("button", { name: "Aplicar" }));

    expect(onApply).toHaveBeenCalledWith({ month: 11, year: 2025 }, { month: 2, year: 2026 });
  });

  it("fim antes do início: avisa e não deixa aplicar", async () => {
    const onApply = vi.fn();
    render(<MonthRangePicker start={{ month: 11, year: 2026 }} onApply={onApply} />);
    await open();

    await pick(/Mês inicial/, "Março");
    await pick(/Mês final/, "Janeiro");

    expect(screen.getByRole("alert")).toHaveTextContent("O fim do período não pode ser antes do início.");
    expect(screen.getByRole("button", { name: "Aplicar" })).toBeDisabled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it("não oferece meses futuros no ano atual", async () => {
    render(<MonthRangePicker start={{ month: 9, year: 2026 }} onApply={vi.fn()} />);
    await open();
    await userEvent.click(screen.getByRole("combobox", { name: /Mês final/ }));

    expect(await screen.findByRole("option", { name: "Novembro" })).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("option", { name: "Dezembro" })).toHaveAttribute("aria-disabled", "true");
  });

  it("ao escolher o ano atual com um mês que ainda não chegou, recua para o mês atual", async () => {
    const onApply = vi.fn();
    render(<MonthRangePicker start={{ month: 12, year: 2025 }} end={{ month: 12, year: 2025 }} onApply={onApply} />);
    await open();

    await pick(/Ano final/, "2026");
    await userEvent.click(screen.getByRole("button", { name: "Aplicar" }));

    expect(onApply).toHaveBeenCalledWith({ month: 12, year: 2025 }, { month: 11, year: 2026 });
  });

  it("com maxPeriod, oferece os meses e anos futuros até o limite", async () => {
    const onApply = vi.fn();
    render(<MonthRangePicker start={{ month: 11, year: 2026 }} onApply={onApply} maxPeriod={{ month: 3, year: 2027 }} />);
    await open();

    await userEvent.click(screen.getByRole("combobox", { name: /Ano final/ }));
    expect(await screen.findByRole("option", { name: "2027" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    await pick(/Ano final/, "2027");
    // Dezembro de 2027 passa do limite: o mês recua para março, o último permitido.
    expect(screen.getByRole("combobox", { name: /Mês final/ })).toHaveTextContent("Março");
    await userEvent.click(screen.getByRole("combobox", { name: /Mês final/ }));
    expect(await screen.findByRole("option", { name: "Março" })).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("option", { name: "Abril" })).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{Escape}");

    await userEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(onApply).toHaveBeenCalledWith({ month: 11, year: 2026 }, { month: 3, year: 2027 });
  });

  it("reabre com o período vigente, descartando o que ficou pela metade", async () => {
    render(<MonthRangePicker start={{ month: 1, year: 2026 }} end={{ month: 3, year: 2026 }} onApply={vi.fn()} />);
    await open();
    await pick(/Mês final/, "Junho");
    await userEvent.keyboard("{Escape}");

    await open();

    expect(screen.getByRole("combobox", { name: /Mês final/ })).toHaveTextContent("Março");
  });
});
