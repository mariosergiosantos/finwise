import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Financings from "@/pages/Financings";
import { useAuth } from "@/hooks/useAuth";
import {
  useCreateFinancing,
  useDeleteFinancing,
  useFinancings,
  useFinancingsSummary,
  usePayFinancingInstallment,
} from "@/hooks/useFinancings";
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

vi.mock("@/hooks/useInstitutions", () => ({
  useInstitutions: () => ({ data: [], isLoading: false }),
  useCreateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteInstitution: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useFinancings");
vi.mock("@/hooks/use-toast");

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);

describe("Financings page — behavior", () => {
  const toast = vi.fn();
  const createMutateAsync = vi.fn();
  const deleteMutateAsync = vi.fn();
  const payMutateAsync = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({
      user: { id: "u1", email: "test@test.com" },
      loading: false,
      signIn: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
    });
    vi.mocked(useFinancings).mockReturnValue(
      q({
        data: [
          {
            id: "f1",
            name: "Financiamento Carro",
            type: "vehicle",
            institution: "Itau",
            total_amount: 40000,
            outstanding_amount: 30000,
            monthly_payment: 1200,
            installments_total: 36,
            installments_paid: 6,
            status: "active",
          },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      }),
    );
    vi.mocked(useFinancingsSummary).mockReturnValue(
      q({
        totalDebt: 40000,
        totalMonthlyPayment: 1200,
        totalPaid: 7200,
        totalInstallmentsRemaining: 30,
      }),
    );
    vi.mocked(useCreateFinancing).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: createMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useDeleteFinancing).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: deleteMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(usePayFinancingInstallment).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: payMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useToast).mockReturnValue({ toast } as any);
  });

  it("creates a financing from the form", async () => {
    const { container } = render(
      <MemoryRouter>
        <Financings />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Novo Financiamento/i }));

    fireEvent.change(screen.getByPlaceholderText("Ex: Financiamento Casa"), { target: { value: "Apartamento" } });
    fireEvent.change(screen.getByPlaceholderText("Ex: Banco do Brasil"), { target: { value: "Caixa" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[0], { target: { value: "150000" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[2], { target: { value: "1200" } });
    fireEvent.change(screen.getAllByPlaceholderText("0,00")[3], { target: { value: "9,5" } });
    fireEvent.change(screen.getByPlaceholderText("48"), { target: { value: "120" } });
    fireEvent.change(container.querySelectorAll("input")[9], { target: { value: "2036-01-10" } });

    fireEvent.click(screen.getByRole("button", { name: /Criar Financiamento/i }));

    await waitFor(() => expect(createMutateAsync).toHaveBeenCalled());
    expect(createMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Apartamento",
        institution: "Caixa",
        total_amount: 150000,
        monthly_payment: 1200,
        interest_rate: 9.5,
        installments_total: 120,
        outstanding_amount: 150000,
      }),
    );
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/criado/i) });
  });

  it("pays an installment and deletes a financing", async () => {
    render(
      <MemoryRouter>
        <Financings />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Pagar parcela/i }));
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(payMutateAsync).toHaveBeenCalledWith("f1"));
    await waitFor(() => expect(deleteMutateAsync).toHaveBeenCalledWith("f1"));
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/Parcela paga/i) });
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/exclu/i) });
  });
});
