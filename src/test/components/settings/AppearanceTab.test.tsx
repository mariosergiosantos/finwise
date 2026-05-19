import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useTheme } from "next-themes";
import { AppearanceTab } from "@/components/settings/AppearanceTab";

const mockSetTheme = vi.fn();

vi.mock("next-themes", () => ({
  useTheme: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useTheme).mockReturnValue({ theme: "system", setTheme: mockSetTheme } as any);
});

describe("AppearanceTab", () => {
  it("renderiza as três opções de tema", () => {
    render(<AppearanceTab />);
    expect(screen.getByLabelText(/Claro/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Escuro/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Sistema/i)).toBeInTheDocument();
  });

  it("exibe o subtítulo descritivo da opção Sistema", () => {
    render(<AppearanceTab />);
    expect(
      screen.getByText(/segue as configurações do seu dispositivo/i)
    ).toBeInTheDocument();
  });

  it("exibe o título e descrição do card", () => {
    render(<AppearanceTab />);
    expect(screen.getByText("Aparência")).toBeInTheDocument();
    expect(
      screen.getByText(/escolha como o finwise hub deve aparecer/i)
    ).toBeInTheDocument();
  });

  it("clicar em Claro chama setTheme com 'light'", async () => {
    vi.mocked(useTheme).mockReturnValue({ theme: "dark", setTheme: mockSetTheme } as any);
    render(<AppearanceTab />);
    await userEvent.click(screen.getByLabelText(/Claro/i));
    expect(mockSetTheme).toHaveBeenCalledWith("light");
  });

  it("clicar em Escuro chama setTheme com 'dark'", async () => {
    vi.mocked(useTheme).mockReturnValue({ theme: "light", setTheme: mockSetTheme } as any);
    render(<AppearanceTab />);
    await userEvent.click(screen.getByLabelText(/Escuro/i));
    expect(mockSetTheme).toHaveBeenCalledWith("dark");
  });

  it("clicar em Sistema chama setTheme com 'system'", async () => {
    vi.mocked(useTheme).mockReturnValue({ theme: "light", setTheme: mockSetTheme } as any);
    render(<AppearanceTab />);
    await userEvent.click(screen.getByLabelText(/Sistema/i));
    expect(mockSetTheme).toHaveBeenCalledWith("system");
  });
});
