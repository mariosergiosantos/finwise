import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSupportMailto, getSupportEmail } from "@/lib/support";

afterEach(() => vi.unstubAllEnvs());

describe("getSupportEmail", () => {
  it("devolve o e-mail configurado, sem espaços", () => {
    vi.stubEnv("VITE_SUPPORT_EMAIL", "  ajuda@finwise.com.br ");
    expect(getSupportEmail()).toBe("ajuda@finwise.com.br");
  });

  it.each(["", "   ", "sem-arroba", "a@b", "dois palavras@x.com"])("ignora valor inválido %p", (value) => {
    vi.stubEnv("VITE_SUPPORT_EMAIL", value);
    expect(getSupportEmail()).toBeNull();
  });

  it("devolve null quando a variável não existe", () => {
    vi.stubEnv("VITE_SUPPORT_EMAIL", undefined as unknown as string);
    expect(getSupportEmail()).toBeNull();
  });
});

describe("buildSupportMailto", () => {
  it("preenche o assunto", () => {
    expect(buildSupportMailto("ajuda@finwise.com.br")).toBe("mailto:ajuda@finwise.com.br?subject=Ajuda%20com%20o%20FinWise");
  });

  it("inclui a conta no corpo para o time localizar a pessoa", () => {
    const href = buildSupportMailto("ajuda@finwise.com.br", "maria@test.com");
    expect(decodeURIComponent(href)).toContain("Conta: maria@test.com");
  });
});
