import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { toast as sonner } from "sonner";
import { toast, useToast } from "@/hooks/use-toast";

vi.mock("sonner", () => {
  const fn = vi.fn(() => "id-1") as unknown as Record<string, unknown>;
  fn.error = vi.fn(() => "id-2");
  fn.dismiss = vi.fn();
  return { toast: fn };
});

beforeEach(() => {
  vi.clearAllMocks();
});

// O Radix useToast tinha TOAST_LIMIT=1 (um toast apagava o anterior) e rodava ao lado do sonner. Agora
// é só um adaptador: as chamadas antigas `toast({ title, variant })` saem pelo sonner, o único sistema.
describe("use-toast (adaptador do sonner)", () => {
  it("título e descrição viram um toast neutro", () => {
    toast({ title: "O saldo já confere", description: "Nada a ajustar." });

    expect(sonner).toHaveBeenCalledWith("O saldo já confere", { description: "Nada a ajustar.", duration: undefined });
  });

  it("variant destructive vira toast de erro", () => {
    toast({ title: "Informe um valor válido", variant: "destructive" });

    expect(sonner.error).toHaveBeenCalledWith("Informe um valor válido", { description: undefined, duration: undefined });
    expect(sonner).not.toHaveBeenCalled();
  });

  it("só com descrição, ela vira a mensagem principal", () => {
    toast({ description: "Salvo." });

    expect(sonner).toHaveBeenCalledWith("Salvo.", { description: undefined, duration: undefined });
  });

  it("action vira o botão do sonner", () => {
    const onClick = vi.fn();
    toast({ title: "Limite", action: { label: "Ver planos", onClick } });

    expect(sonner).toHaveBeenCalledWith("Limite", expect.objectContaining({ action: { label: "Ver planos", onClick } }));
  });

  it("devolve id e dismiss para quem quiser fechar o toast", () => {
    const shown = toast({ title: "x" });

    shown.dismiss();

    expect(shown.id).toBe("id-1");
    expect(sonner.dismiss).toHaveBeenCalledWith("id-1");
  });

  it("useToast expõe toast e dismiss estáveis", () => {
    const { result, rerender } = renderHook(() => useToast());
    const first = result.current.toast;
    rerender();

    expect(result.current.toast).toBe(first);
    result.current.dismiss("abc");
    expect(sonner.dismiss).toHaveBeenCalledWith("abc");
  });
});
