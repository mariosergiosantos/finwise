import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Investments from "@/pages/Investments";
import { useAuth } from "@/hooks/useAuth";
import {
  useCreateInvestment,
  useDeleteInvestment,
  useInvestments,
  useInvestmentsSummary,
  useUpdateInvestment,
} from "@/hooks/useInvestments";
import { useToast } from "@/hooks/use-toast";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));

vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
  SheetContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SheetHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SheetTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  SheetDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
}));

vi.mock("@/components/ui/alert-dialog", () => ({
  AlertDialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AlertDialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: { children: React.ReactNode }) => <h3>{children}</h3>,
  AlertDialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  AlertDialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogCancel: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button>,
  AlertDialogAction: ({
    children,
    onClick,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
  }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

vi.mock("recharts", () => ({
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: () => null,
  Legend: () => null,
}));

vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [], isLoading: false }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useInvestments");
vi.mock("@/hooks/use-toast");

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);

describe("Investments page — behavior", () => {
  const toast = vi.fn();
  const createMutateAsync = vi.fn();
  const updateMutateAsync = vi.fn();
  const deleteMutateAsync = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "test@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    vi.mocked(useInvestments).mockReturnValue(
      q({
        data: [
          {
            id: "i1",
            name: "CDB Banco X",
            type: "fixed_income",
            institution: "Banco X",
            amount: 1000,
            currentValue: 1100,
            startDate: "2026-01-10",
            endDate: "2027-01-10",
            rate: 12.5,
            rateType: "prefixado",
            status: "active",
            description: "Aplicacao inicial",
          },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    vi.mocked(useInvestmentsSummary).mockReturnValue(
      q({
        totalInvested: 1000,
        totalCurrentValue: 1100,
        totalReturns: 100,
        returnPercentage: 10,
        count: 1,
        byType: { fixed_income: { current: 1100 } },
        byInstitution: { "Banco X": { current: 1100 } },
      }),
    );
    vi.mocked(useCreateInvestment).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: createMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useUpdateInvestment).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: updateMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useDeleteInvestment).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: deleteMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useToast).mockReturnValue({ toast } as any);
  });

  it("creates a new investment", async () => {
    render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Novo Investimento/i }));
    fireEvent.change(screen.getByPlaceholderText("Ex: CDB Banco X"), { target: { value: "Tesouro Selic" } });
    fireEvent.change(screen.getByPlaceholderText("Ex: Banco do Brasil"), { target: { value: "Tesouro Direto" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[0], { target: { value: "5000" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[1], { target: { value: "5200" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[2], { target: { value: "11,8" } });

    fireEvent.click(screen.getByRole("button", { name: /Criar Investimento/i }));

    await waitFor(() => expect(createMutateAsync).toHaveBeenCalled());
    expect(createMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Tesouro Selic",
        institution: "Tesouro Direto",
        amount: 5000,
        current_value: 5200,
        rate: 11.8,
      }),
    );
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/criado/i) });
  });

  it("edits and deletes an investment", async () => {
    const { container } = render(
      <MemoryRouter>
        <Investments />
      </MemoryRouter>,
    );

    const editButton = container.querySelector("svg.lucide-pencil")?.closest("button");
    if (!editButton) {
      throw new Error("Edit button not found");
    }

    fireEvent.click(editButton);
    fireEvent.change(screen.getByDisplayValue("CDB Banco X"), { target: { value: "CDB Ajustado" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar Altera/i }));

    await waitFor(() => expect(updateMutateAsync).toHaveBeenCalled());
    expect(updateMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "i1",
        name: "CDB Ajustado",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(deleteMutateAsync).toHaveBeenCalledWith("i1"));
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/exclu/i) });
  });
});
