import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InstitutionsPanel } from "@/components/institutions/InstitutionsPanel";
import type { Account } from "@/hooks/useAccounts";

const institutions = vi.hoisted(() => ({ list: [] as unknown[] }));

vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: institutions.list }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const nubank = { id: "i-1", name: "Nubank", sigla: "NU", color: "#6366f1" };
const xp = { id: "i-2", name: "XP", sigla: "XP", color: "#000000" };
const previ = { id: "i-3", name: "Previ", sigla: "PRV", color: "#10b981" };

const account = (id: string, institutionId: string | null, type = "checking") =>
  ({ id, institutionId, type }) as unknown as Account;

beforeEach(() => {
  institutions.list = [nubank, xp, previ];
});

describe("InstitutionsPanel", () => {
  it("lista todas as instituições com os tipos de conta e a quantidade, inclusive as sem contas", () => {
    render(
      <InstitutionsPanel
        accounts={[
          account("a1", "i-1", "savings"),
          account("a2", "i-1", "checking"),
          account("a3", "i-1", "credit_card"),
          account("a4", "i-2", "checking"),
          account("a5", null),
        ]}
      />,
    );

    const items = screen.getAllByRole("listitem");

    // Nubank: três tipos, na ordem padrão do app (corrente, poupança, cartão), cada um uma vez.
    expect(within(items[0]).getByText("Nubank")).toBeInTheDocument();
    expect(
      within(items[0]).getAllByText(/Conta corrente|Poupança|Cartão de crédito/).map((el) => el.textContent),
    ).toEqual(["Conta corrente", "Poupança", "Cartão de crédito"]);
    expect(within(items[0]).getByText("3 contas")).toBeInTheDocument();

    expect(within(items[1]).getByText("Conta corrente")).toBeInTheDocument();
    expect(within(items[1]).getByText("1 conta")).toBeInTheDocument();

    expect(within(items[2]).getByText("Sem contas")).toBeInTheDocument();
    expect(within(items[2]).queryByText("Conta corrente")).not.toBeInTheDocument();
  });

  it("não repete o tipo quando a instituição tem duas contas do mesmo tipo", () => {
    render(<InstitutionsPanel accounts={[account("a1", "i-1"), account("a2", "i-1")]} />);

    const items = screen.getAllByRole("listitem");
    expect(within(items[0]).getAllByText("Conta corrente")).toHaveLength(1);
    expect(within(items[0]).getByText("2 contas")).toBeInTheDocument();
  });

  it("mostra o estado vazio e permite cadastrar a primeira instituição", async () => {
    institutions.list = [];
    render(<InstitutionsPanel accounts={[]} />);

    expect(screen.getByText("Nenhuma instituição cadastrada")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Nova instituição/ }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Nova instituição")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Nome")).toHaveValue("");
    expect(within(dialog).queryByRole("button", { name: "Excluir instituição" })).not.toBeInTheDocument();
  });

  it("abre a edição (com exclusão) da instituição escolhida", async () => {
    render(<InstitutionsPanel accounts={[]} />);

    await userEvent.click(screen.getByRole("button", { name: "Gerenciar instituição XP" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Editar instituição")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Nome")).toHaveValue("XP");
    expect(within(dialog).getByRole("button", { name: "Excluir instituição" })).toBeInTheDocument();
  });
});
