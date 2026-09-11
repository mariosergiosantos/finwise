import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Budgets from "@/pages/Budgets";
import { useAuth } from "@/hooks/useAuth";
import { useBudgets, useBudgetSpending, useDeleteBudget, useUpsertBudget } from "@/hooks/useBudgets";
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

vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useBudgets");
vi.mock("@/hooks/use-toast");
vi.mock("@/hooks/useUserCategories", () => ({
  useFlatCategories: () => ({ data: [], isLoading: false }),
}));

const q = (data: unknown) => ({ data, isLoading: false, isError: false, error: null } as any);

describe("Budgets page — behavior", () => {
  const toast = vi.fn();
  const upsertMutateAsync = vi.fn();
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
    vi.mocked(useBudgets).mockReturnValue(
      q([
        { id: "b1", categoryId: "cat-1", category: "Alimentação", monthlyLimit: 500 },
      ]),
    );
    vi.mocked(useBudgetSpending).mockReturnValue(q({ Alimentação: 350 }));
    vi.mocked(useUpsertBudget).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: upsertMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useDeleteBudget).mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: deleteMutateAsync,
      isPending: false,
    } as any);
    vi.mocked(useToast).mockReturnValue({ toast } as any);
  });

  it("updates an existing budget limit", async () => {
    const { container } = render(
      <MemoryRouter>
        <Budgets />
      </MemoryRouter>,
    );

    const buttons = Array.from(container.querySelectorAll("button"));
    fireEvent.click(buttons[1]);

    const limitInput = screen.getByDisplayValue("500");
    fireEvent.change(limitInput, { target: { value: "650,5" } });

    const saveButtons = Array.from(container.querySelectorAll("button"));
    fireEvent.click(saveButtons[1]);

    await waitFor(() => expect(upsertMutateAsync).toHaveBeenCalled());
    expect(upsertMutateAsync).toHaveBeenCalledWith({
      categoryId: "cat-1",
      monthlyLimit: 650.5,
      month: null,
      year: null,
    });
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/atualizado/i) });
  });

  it("deletes a budget and shows feedback", async () => {
    render(
      <MemoryRouter>
        <Budgets />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    await waitFor(() => expect(deleteMutateAsync).toHaveBeenCalledWith("b1"));
    expect(toast).toHaveBeenCalledWith({ title: expect.stringMatching(/exclu/i) });
  });
});
