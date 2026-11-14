import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PasswordInput } from "@/components/ui/password-input";

describe("PasswordInput", () => {
  it("nasce oculto e alterna ao clicar no olho, mantendo o que foi digitado", async () => {
    render(<PasswordInput aria-label="Campo" />);
    const input = screen.getByLabelText("Campo");
    await userEvent.type(input, "segredo1");
    expect(input).toHaveAttribute("type", "password");

    const toggle = screen.getByRole("button", { name: "Mostrar senha" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(toggle);

    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveValue("segredo1");
    expect(screen.getByRole("button", { name: "Ocultar senha" })).toHaveAttribute("aria-pressed", "true");
  });

  it("o botão não envia o formulário", async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(<form onSubmit={onSubmit}><PasswordInput aria-label="Campo" /></form>);

    await userEvent.click(screen.getByRole("button", { name: "Mostrar senha" }));

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("repassa as props do input (id, required, autoComplete)", () => {
    render(<PasswordInput aria-label="Campo" id="x" required autoComplete="new-password" />);
    const input = screen.getByLabelText("Campo");
    expect(input).toHaveAttribute("id", "x");
    expect(input).toBeRequired();
    expect(input).toHaveAttribute("autocomplete", "new-password");
  });
});
