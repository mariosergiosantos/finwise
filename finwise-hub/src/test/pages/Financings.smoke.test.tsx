import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  useFinancings,
  useCreateFinancing,
  useUpdateFinancing,
  useDeleteFinancing,
  usePayFinancingInstallment,
  useFinancingsSummary,
} from "@/hooks/useFinancings";
import Financings from "@/pages/Financings";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useFinancings");

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const mockUser = { id: "u1", email: "test@test.com" };
const mockFinancings = [
  {
    id: "f1", name: "Financiamento Carro", type: "vehicle",
    institution: "Itaú", total_amount: 40000, outstanding_amount: 30000,
    monthly_payment: 1200, installments_total: 36, installments_paid: 6,
    start_date: "2024-01-01", status: "active",
  },
];
const mockSummary = { totalDebt: 40000, monthlyPayment: 1200, totalPaid: 7200, remainingInstallments: 30 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useFinancings).mockReturnValue(q(mockFinancings));
  vi.mocked(useFinancingsSummary).mockReturnValue(q(mockSummary));
  vi.mocked(useCreateFinancing).mockReturnValue(m());
  vi.mocked(useUpdateFinancing).mockReturnValue(m());
  vi.mocked(useDeleteFinancing).mockReturnValue(m());
  vi.mocked(usePayFinancingInstallment).mockReturnValue(m());
});

describe("Financings page — smoke tests", () => {
  it("renders without crashing", () => {
    render(<MemoryRouter><Financings /></MemoryRouter>);
    expect(screen.getByTestId("layout")).toBeDefined();
  });

  it("renders with financing data", () => {
    render(<MemoryRouter><Financings /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders loading state", () => {
    vi.mocked(useFinancings).mockReturnValue({ data: undefined, isLoading: true } as any);
    render(<MemoryRouter><Financings /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders empty list gracefully", () => {
    vi.mocked(useFinancings).mockReturnValue(q([]));
    vi.mocked(useFinancingsSummary).mockReturnValue(q({}));
    render(<MemoryRouter><Financings /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });
});
