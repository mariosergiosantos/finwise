import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TransferSuggestionsDialog } from "@/components/transactions/TransferSuggestionsDialog";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import type { TransferSuggestion } from "@/hooks/useTransferSuggestions";

vi.mock("@/lib/api", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")),
  api: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("@/hooks/useAuth");
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useValuesVisibility", () => ({ useFormatCurrency: () => (v: number) => `R$ ${v}` }));

const item = (id: string, description: string) => ({ id, date: "2026-11-10", amount: 50, description, accountName: "Conta" });
const sug = (id: string, expenseId: string, description: string): TransferSuggestion => ({
  id, kind: "pair", reason: "own_transfer", expense: item(expenseId, description), income: item(`in-${id}`, "entrada"),
});

let list: TransferSuggestion[];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "u1" } } as never);
  list = [sug("s1", "e1", "Saída Um"), sug("s2", "e2", "Saída Dois"), sug("s3", "e2", "Saída Dois")];
  vi.mocked(api.get).mockImplementation(async () => ({ data: [...list] }));
  vi.mocked(api.post).mockImplementation(async (path: string) => {
    const [, id, action] = /suggestions\/([^/]+)\/(accept|dismiss)/.exec(path) ?? [];
    list = list.filter((s) => s.id !== id);
    void action;
    return { ok: true };
  });
});

const renderDialog = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><TransferSuggestionsDialog open onClose={vi.fn()} /></QueryClientProvider>);
};

describe("TransferSuggestionsDialog: lista após resolver", () => {
  it("o cartão some depois de confirmar", async () => {
    renderDialog();
    expect(await screen.findByText("Saída Um")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Confirmar transferência" })[0]);
    await waitFor(() => expect(screen.queryByText("Saída Um")).not.toBeInTheDocument());
    expect(screen.getByText("Saída Dois")).toBeInTheDocument();
  });

  it("o grupo ambíguo some depois de descartar em lote", async () => {
    renderDialog();
    expect(await screen.findByText("Saída Dois")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Não é transferência" })[1]);
    await waitFor(() => expect(screen.queryByText("Saída Dois")).not.toBeInTheDocument());
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Saída Um")).toBeInTheDocument();
  });
});
