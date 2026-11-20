import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InstitutionSelect } from "@/components/institutions/InstitutionSelect";
import { InstitutionNameSelect } from "@/components/institutions/InstitutionNameSelect";

const createMutateAsync = vi.hoisted(() => vi.fn());
const toastMock = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: toastMock }) }));
vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({
    data: [
      { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1" },
      { id: "i-2", name: "Itaú", sigla: "ITA", color: "#f59e0b" },
    ],
  }),
  useCreateInstitution: () => ({ mutateAsync: createMutateAsync, isPending: false }),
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
    SelectGroup: ({ children }: { children: React.ReactNode }) => <div role="group">{children}</div>,
    SelectLabel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SelectSeparator: () => <hr />,
    SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => {
      const onChange = React.useContext(Ctx);
      return <button type="button" onClick={() => onChange(value)}>{children}</button>;
    },
  };
});

// O diálogo de criação é testado à parte; aqui só importa que ele abra.
vi.mock("@/components/institutions/InstitutionDialog", () => ({
  InstitutionDialog: ({ open, onSaved }: { open: boolean; onSaved?: (i: { id: string; name: string }) => void }) =>
    open ? <button onClick={() => onSaved?.({ id: "i-novo", name: "Previ Nova" })}>diálogo-aberto</button> : null,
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

describe("InstitutionSelect — catálogo de bancos e fintechs", () => {
  // Antes, a primeira conta exigia abrir "Nova instituição" e digitar nome, sigla e cor só para "Nubank".
  it("oferece os bancos do catálogo que a pessoa ainda não tem", () => {
    render(<InstitutionSelect value={null} onChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Bradesco" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inter" })).toBeInTheDocument();
    // Nubank e Itaú já estão cadastrados: aparecem uma vez só, em "suas instituições".
    expect(screen.getAllByRole("button", { name: "Nubank" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Itaú" })).toHaveLength(1);
  });

  it("escolher um banco do catálogo cria a instituição e a seleciona", async () => {
    createMutateAsync.mockResolvedValue({ id: "i-novo", name: "Inter", sigla: "INT", color: "#FF7A00" });
    const onChange = vi.fn();
    render(<InstitutionSelect value={null} onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: "Inter" }));

    expect(createMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ name: "Inter", sigla: "INT", color: expect.stringMatching(/^#/) }));
    expect(onChange).toHaveBeenCalledWith("i-novo");
  });

  it("se não conseguir criar, avisa e não seleciona nada", async () => {
    createMutateAsync.mockRejectedValue(new Error("Instituição já cadastrada."));
    const onChange = vi.fn();
    render(<InstitutionSelect value={null} onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: "Bradesco" }));

    expect(toastMock).toHaveBeenCalledWith({
      title: "Não foi possível adicionar o banco",
      description: "Instituição já cadastrada.",
      variant: "destructive",
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("a criação manual segue disponível para o que não está no catálogo", () => {
    render(<InstitutionSelect value={null} onChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: /Nova instituição/ })).toBeInTheDocument();
  });
});

describe("InstitutionSelect — obrigatória", () => {
  it("sem a opção 'Sem instituição' e com instrução no lugar do valor vazio", () => {
    render(<InstitutionSelect value={null} onChange={vi.fn()} required />);

    expect(screen.queryByRole("button", { name: "Sem instituição" })).not.toBeInTheDocument();
    expect(screen.getByText("Selecione a instituição")).toBeInTheDocument();
    // Sem valor escolhido: o seletor fica vazio (não cai em "Sem instituição").
    expect(screen.getByTestId("select")).not.toHaveAttribute("data-value");
  });

  it("segue listando e selecionando as instituições", async () => {
    const onChange = vi.fn();
    render(<InstitutionSelect value={null} onChange={onChange} required />);

    await userEvent.click(screen.getByRole("button", { name: "Itaú" }));
    expect(onChange).toHaveBeenCalledWith("i-2");
  });
});

describe("InstitutionNameSelect", () => {
  it("lista só as cadastradas e devolve id e nome", async () => {
    const onChange = vi.fn();
    render(<InstitutionNameSelect name="" institutionId={null} onChange={onChange} />);

    expect(screen.getByTestId("select")).toHaveAttribute("data-value", "__none__");
    expect(screen.getByRole("button", { name: "Nubank" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Itaú" }));
    expect(onChange).toHaveBeenCalledWith({ id: "i-2", name: "Itaú" });
  });

  it("mostra a instituição vinculada pelo id, mesmo que a cópia do nome esteja desatualizada", () => {
    render(<InstitutionNameSelect name="Nome antigo" institutionId="i-1" onChange={vi.fn()} />);

    expect(screen.getByTestId("select")).toHaveAttribute("data-value", "i-1");
    expect(screen.queryByRole("button", { name: /não cadastrada/ })).not.toBeInTheDocument();
  });

  it("vincula sozinho um registro antigo cujo nome bate com uma instituição cadastrada", () => {
    const onChange = vi.fn();
    render(<InstitutionNameSelect name="Itaú" institutionId={null} onChange={onChange} />);

    expect(screen.getByTestId("select")).toHaveAttribute("data-value", "i-2");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ id: "i-2", name: "Itaú" });
  });

  it("'Sem instituição' limpa id e nome", async () => {
    const onChange = vi.fn();
    render(<InstitutionNameSelect name="Nubank" institutionId="i-1" onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: "Sem instituição" }));
    expect(onChange).toHaveBeenCalledWith({ id: null, name: "" });
  });

  it("mantém um nome antigo sem cadastro como 'não cadastrada', sem alterá-lo", async () => {
    const onChange = vi.fn();
    render(<InstitutionNameSelect name="Banco Extinto" institutionId={null} onChange={onChange} />);

    expect(screen.getByTestId("select")).toHaveAttribute("data-value", "__legacy__");
    await userEvent.click(screen.getByRole("button", { name: "Banco Extinto · não cadastrada" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("'Nova instituição' abre o cadastro e seleciona a criada", async () => {
    const onChange = vi.fn();
    render(<InstitutionNameSelect name="" institutionId={null} onChange={onChange} />);

    await userEvent.click(screen.getByRole("button", { name: /Nova instituição/ }));
    expect(onChange).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "diálogo-aberto" }));
    expect(onChange).toHaveBeenCalledWith({ id: "i-novo", name: "Previ Nova" });
  });
});
