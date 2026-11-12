import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InstitutionSelect } from "@/components/institutions/InstitutionSelect";
import { InstitutionNameInput } from "@/components/institutions/InstitutionNameInput";

vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({
    data: [
      { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1" },
      { id: "i-2", name: "Itaú", sigla: "ITA", color: "#f59e0b" },
    ],
  }),
}));

// Radix Select não é operável no jsdom: troca por botões que disparam onValueChange.
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const Ctx = React.createContext<(value: string) => void>(() => {});
  return {
    Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: React.ReactNode }) => (
      <Ctx.Provider value={onValueChange}><div data-testid="select" data-value={value}>{children}</div></Ctx.Provider>
    ),
    SelectTrigger: ({ children, id }: { children: React.ReactNode; id?: string }) => <div id={id}>{children}</div>,
    SelectValue: ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>,
    SelectContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => {
      const onChange = React.useContext(Ctx);
      return <button type="button" onClick={() => onChange(value)}>{children}</button>;
    },
  };
});

// O diálogo de criação é testado à parte; aqui só importa que ele abra.
vi.mock("@/components/institutions/InstitutionDialog", () => ({
  InstitutionDialog: ({ open, onSaved }: { open: boolean; onSaved?: (i: { id: string }) => void }) =>
    open ? <button onClick={() => onSaved?.({ id: "i-novo" })}>diálogo-aberto</button> : null,
}));

beforeEach(() => vi.clearAllMocks());

describe("InstitutionSelect", () => {
  it("lista as instituições e seleciona uma", async () => {
    const onChange = vi.fn();
    render(<InstitutionSelect value={null} onChange={onChange} />);

    expect(screen.getByTestId("select")).toHaveAttribute("data-value", "__none__");
    await userEvent.click(screen.getByRole("button", { name: "Itaú" }));

    expect(onChange).toHaveBeenCalledWith("i-2");
  });

  it("'Sem instituição' devolve null", async () => {
    const onChange = vi.fn();
    render(<InstitutionSelect value="i-1" onChange={onChange} />);

    expect(screen.getByTestId("select")).toHaveAttribute("data-value", "i-1");
    await userEvent.click(screen.getByRole("button", { name: "Sem instituição" }));

    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("'Nova instituição' abre o diálogo e seleciona a criada", async () => {
    const onChange = vi.fn();
    render(<InstitutionSelect value={null} onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: /Nova instituição/ }));
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "diálogo-aberto" }));
    expect(onChange).toHaveBeenCalledWith("i-novo");
  });
});

describe("InstitutionNameInput", () => {
  it("sugere as instituições cadastradas e aceita texto livre", async () => {
    const onChange = vi.fn();
    const { container } = render(<InstitutionNameInput value="" onChange={onChange} />);

    const options = Array.from(container.querySelectorAll("datalist option")).map((o) => o.getAttribute("value"));
    expect(options).toEqual(["Nubank", "Itaú"]);

    await userEvent.type(screen.getByPlaceholderText("Ex: Banco do Brasil"), "X");
    expect(onChange).toHaveBeenCalledWith("X");
  });
});
