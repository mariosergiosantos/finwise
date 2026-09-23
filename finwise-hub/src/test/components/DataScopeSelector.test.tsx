import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { DataScopeSelector } from "@/components/DataScopeSelector";
import { OwnerBadge } from "@/components/OwnerBadge";
import { useAuth } from "@/hooks/useAuth";
import { useDataScope } from "@/hooks/useDataScope";

vi.mock("@/hooks/useAuth");
vi.mock("@/hooks/useDataScope", () => ({ useDataScope: vi.fn() }));

const members = [
  { memberId: null, userId: "owner", email: "ana@x.com", displayName: "Ana", role: "OWNER", status: "ACTIVE", joinedAt: null },
  { memberId: "m1", userId: "me", email: "me@x.com", displayName: "Eu", role: "MEMBER", status: "ACTIVE", joinedAt: null },
];

function mockScope(overrides: Record<string, unknown> = {}) {
  vi.mocked(useDataScope).mockReturnValue({
    scope: "family",
    setScope: vi.fn(),
    members,
    isFamilyAvailable: true,
    ownerLabel: (userId: string | null | undefined) => (userId === "owner" ? "Ana" : null),
    isReadOnly: () => false,
    canShare: true,
    ...overrides,
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ user: { id: "me", email: "me@x.com" } } as never);
});

describe("DataScopeSelector", () => {
  it("não aparece sem grupo familiar ativo", () => {
    mockScope({ isFamilyAvailable: false });

    const { container } = render(<DataScopeSelector />);

    expect(container).toBeEmptyDOMElement();
  });

  it("mostra a visão atual quando a família está disponível", () => {
    mockScope();

    render(<DataScopeSelector />);

    expect(screen.getByLabelText("Visão dos dados")).toHaveTextContent("Família (conjunto)");
  });
});

describe("OwnerBadge", () => {
  it("identifica o dono de itens de outro membro e some para os próprios", () => {
    mockScope();

    const { rerender, container } = render(<OwnerBadge userId="owner" />);
    expect(screen.getByText("Ana")).toBeInTheDocument();

    rerender(<OwnerBadge userId="me" />);
    expect(container).toBeEmptyDOMElement();
  });
});
