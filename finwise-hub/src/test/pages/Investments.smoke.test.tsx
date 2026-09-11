import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import {
  useInvestments,
  useCreateInvestment,
  useUpdateInvestment,
  useDeleteInvestment,
  useInvestmentsSummary,
} from "@/hooks/useInvestments";
import Investments from "@/pages/Investments";

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));
vi.mock("recharts", () => ({
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Tooltip: () => null,
  Legend: () => null,
}));
vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useInvestments");

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);
const m = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false } as any);

const mockUser = { id: "u1", email: "test@test.com" };
const mockInvestments = [
  {
    id: "i1", name: "Tesouro Direto", type: "fixed_income",
    institution: "XP", amount: 5000, currentValue: 5500,
    startDate: "2025-01-01", status: "active", rate: 12, rateType: "CDI",
  },
];
const mockSummary = {
  totalInvested: 5000,
  totalCurrentValue: 5500,
  totalReturns: 500,
  returnPercentage: 10,
  count: 1,
  byType: { fixed_income: { current: 5500 } },
  byInstitution: { XP: { current: 5500 } },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: mockUser, loading: false, signIn: vi.fn(), signUp: vi.fn(), signOut: vi.fn() });
  vi.mocked(useInvestments).mockReturnValue(q({
    data: mockInvestments,
    meta: { page: 1, limit: 20, total: 1 },
  }));
  vi.mocked(useInvestmentsSummary).mockReturnValue(q(mockSummary));
  vi.mocked(useCreateInvestment).mockReturnValue(m());
  vi.mocked(useUpdateInvestment).mockReturnValue(m());
  vi.mocked(useDeleteInvestment).mockReturnValue(m());
});

describe("Investments page — smoke tests", () => {
  it("renders without crashing", () => {
    render(<MemoryRouter><Investments /></MemoryRouter>);
    expect(screen.getByTestId("layout")).toBeDefined();
  });

  it("renders with investment data", () => {
    render(<MemoryRouter><Investments /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders loading state", () => {
    vi.mocked(useInvestments).mockReturnValue({ data: undefined, isLoading: true } as any);
    render(<MemoryRouter><Investments /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });

  it("renders empty investment list", () => {
    vi.mocked(useInvestments).mockReturnValue(q({ data: [], meta: { page: 1, limit: 20, total: 0 } }));
    vi.mocked(useInvestmentsSummary).mockReturnValue(q({}));
    render(<MemoryRouter><Investments /></MemoryRouter>);
    expect(document.body.innerHTML).not.toBe("");
  });
});
