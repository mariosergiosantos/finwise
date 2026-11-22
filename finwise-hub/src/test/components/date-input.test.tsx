import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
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
});
