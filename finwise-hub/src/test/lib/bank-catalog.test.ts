import { describe, it, expect } from "vitest";
import { BANK_CATALOG, availableCatalogBanks } from "@/lib/bank-catalog";

describe("BANK_CATALOG", () => {
  it("tem os 15 principais, entre bancos e fintechs", () => {
    expect(BANK_CATALOG).toHaveLength(15);
    const names = BANK_CATALOG.map((bank) => bank.name);
    for (const expected of ["Nubank", "Itaú", "Bradesco", "Banco do Brasil", "Caixa", "Santander", "Inter", "C6 Bank", "Mercado Pago", "PicPay", "PagBank"]) {
      expect(names).toContain(expected);
    }
  });

  it("cada entrada serve ao backend: nome, sigla de até 3 letras e cor hexadecimal", () => {
    for (const bank of BANK_CATALOG) {
      expect(bank.name.length).toBeGreaterThan(0);
      expect(bank.name.length).toBeLessThanOrEqual(100);
      expect(bank.sigla).toMatch(/^[A-Z0-9]{1,3}$/);
      expect(bank.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("não repete nome nem sigla (o backend recusa nome repetido por usuário)", () => {
    expect(new Set(BANK_CATALOG.map((b) => b.name)).size).toBe(BANK_CATALOG.length);
    expect(new Set(BANK_CATALOG.map((b) => b.sigla)).size).toBe(BANK_CATALOG.length);
  });
});

describe("availableCatalogBanks", () => {
  it("sem instituições cadastradas, oferece todos", () => {
    expect(availableCatalogBanks([])).toHaveLength(15);
  });

  it("esconde o que a pessoa já tem, sem diferenciar maiúsculas nem acentos", () => {
    const names = availableCatalogBanks(["nubank", "ITAU"]).map((b) => b.name);

    expect(names).not.toContain("Nubank");
    expect(names).not.toContain("Itaú");
    expect(names).toContain("Bradesco");
  });

  // O Open Finance cria instituições com o nome por extenso, e o catálogo ofereceria o mesmo banco de novo.
  it("esconde também quando o nome cadastrado tem palavras a mais", () => {
    const names = availableCatalogBanks(["Itaú Unibanco S.A.", "Banco Inter"]).map((b) => b.name);

    expect(names).not.toContain("Itaú");
    expect(names).not.toContain("Inter");
  });

  it("não confunde nomes que só compartilham letras", () => {
    const names = availableCatalogBanks(["Internacional Seguros"]).map((b) => b.name);

    expect(names).toContain("Inter");
  });
});
