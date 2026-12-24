import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DateInput } from "@/components/ui/date-input";

describe("DateInput", () => {
  it("mostra AAAA-MM-DD como dd/mm/aaaa", () => {
    render(<DateInput value="2027-11-30" />);
    expect(screen.getByDisplayValue("30/11/2027")).toBeDefined();
  });

  it("aceita o timestamp completo que a API devolve (DateTime do Prisma) sem estragar o dia", () => {
    render(<DateInput value="2027-11-30T00:00:00.000Z" />);
    expect(screen.getByDisplayValue("30/11/2027")).toBeDefined();
  });

  it("valor vazio fica vazio", () => {
    render(<DateInput value="" />);
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("");
  });

  it("mostra a data com o HH:MM enquanto o campo nao esta em edicao", () => {
    render(<DateInput value="2027-11-30" time="21:26" />);
    expect(screen.getByDisplayValue("30/11/2027 21:26")).toBeDefined();
  });

  it("ao focar mostra so a data e ao sair volta com o HH:MM", () => {
    render(<DateInput value="2027-11-30" time="21:26" />);
    const input = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.focus(input);
    expect(input.value).toBe("30/11/2027");
    fireEvent.blur(input);
    expect(input.value).toBe("30/11/2027 21:26");
  });

  it("sem data completa nao mostra o HH:MM", () => {
    render(<DateInput value="" time="21:26" />);
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("");
  });
});
