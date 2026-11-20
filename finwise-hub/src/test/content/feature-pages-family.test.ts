import { describe, it, expect } from "vitest";
import { FEATURE_PAGES } from "@/content/feature-pages";

describe("feature-pages — plano Família", () => {
  const allText = JSON.stringify(FEATURE_PAGES);

  // O backend permite 3 convidados (o dono conta como membro) e a aba Família diz "até 3". O
  // marketing dizia "convida até 4 membros", o que prometia um convite a mais do que existe.
  it("não promete convidar 4 pessoas", () => {
    expect(allText).not.toMatch(/convida até 4/i);
  });

  it("diz quantos convidados cabem e que são 4 pessoas contando com você", () => {
    const answer = FEATURE_PAGES.flatMap((page) => page.faq).find((faq) => /dividir o orçamento com a família/i.test(faq.question))?.answer;

    expect(answer).toMatch(/até 3 pessoas/);
    expect(answer).toMatch(/4 membros com você/);
  });
});
