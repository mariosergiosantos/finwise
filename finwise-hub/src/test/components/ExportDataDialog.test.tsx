import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExportDataDialog } from "@/components/settings/ExportDataDialog";
import { useExportRequests, useRequestExport, useDownloadExport } from "@/hooks/usePrivacy";

vi.mock("@/hooks/usePrivacy", () => ({
  useExportRequests: vi.fn(),
  useRequestExport: vi.fn(),
  useDownloadExport: vi.fn(),
}));

const download = vi.fn();

const readyRequest = {
  id: "e1",
  status: "ready" as const,
  createdAt: "2026-11-10T12:00:00.000Z",
  completedAt: "2026-11-10T12:05:00.000Z",
  downloadUrl: "/me/export/download/e1",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useExportRequests).mockReturnValue({ data: [readyRequest], isLoading: false } as never);
  vi.mocked(useRequestExport).mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never);
  vi.mocked(useDownloadExport).mockReturnValue({ mutate: download, isPending: false } as never);
});

async function openDialog() {
  render(<ExportDataDialog />);
  await userEvent.click(screen.getByRole("button", { name: /solicitar exportação/i }));
}

describe("ExportDataDialog — download", () => {
  // O link antigo (<a href="/me/export/download/e1">) abria o SPA, sem token e sem o prefixo da API.
  it("baixa pela ação autenticada, não por um link que o navegador abre", async () => {
    await openDialog();

    expect(screen.queryByRole("link", { name: /baixar/i })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /baixar/i }));

    expect(download).toHaveBeenCalledWith("/me/export/download/e1");
  });

  it("desabilita o botão enquanto baixa", async () => {
    vi.mocked(useDownloadExport).mockReturnValue({ mutate: download, isPending: true } as never);
    await openDialog();

    expect(screen.getByRole("button", { name: /baixando/i })).toBeDisabled();
  });

  it("diz a validade real do link: 7 dias depois de pronto", async () => {
    await openDialog();

    expect(screen.getByText(/7 dias/)).toBeInTheDocument();
    expect(screen.queryByText(/conforme configurado pelo controlador/i)).toBeNull();
  });
});
