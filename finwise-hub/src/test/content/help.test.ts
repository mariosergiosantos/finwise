import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HELP_SECTIONS } from "@/content/help";

const read = (file: string) => readFileSync(resolve(__dirname, "../..", file), "utf8");

describe("HELP_SECTIONS", () => {
  const topics = HELP_SECTIONS.flatMap((section) => section.topics);

  it("tem ids únicos, perguntas e respostas preenchidas", () => {
    const ids = topics.map((topic) => topic.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const topic of topics) {
      expect(topic.question.trim().length).toBeGreaterThan(0);
      expect(topic.answer.length).toBeGreaterThan(0);
      for (const paragraph of topic.answer) expect(paragraph.trim().length).toBeGreaterThan(0);
    }
  });

  // A ajuda cita telas e botões pelo nome. Se alguém renomear um deles, este teste lembra de
  // atualizar o texto (ou o rótulo) em vez de deixar a pessoa procurando algo que não existe.
  it.each([
    ["Nova Transação", "pages/Transactions.tsx"],
    ["Transferir", "pages/Transactions.tsx"],
    ["Fixos e parcelas", "pages/Transactions.tsx"],
    ["Exportar CSV", "pages/Transactions.tsx"],
    ["Todo mês", "components/transactions/NewTransactionDialog.tsx"],
    ["Parcelado", "components/transactions/NewTransactionDialog.tsx"],
    ["Cancelar assinatura", "components/settings/PlanTab.tsx"],
    ["Exportar meus dados", "components/settings/PrivacyTab.tsx"],
    ["Excluir minha conta", "components/settings/PrivacyTab.tsx"],
    ["Privacidade e Dados", "pages/Settings.tsx"],
    ["Confirmar e-mail", "components/EmailVerificationBanner.tsx"],
    ["Enviar novo código", "components/EmailVerificationBanner.tsx"],
    ["Primeiros passos", "components/onboarding/OnboardingChecklist.tsx"],
  ])("o rótulo “%s” citado na ajuda existe em %s", (label, file) => {
    const helpText = JSON.stringify(HELP_SECTIONS);
    expect(helpText).toContain(label);
    expect(read(file)).toContain(label);
  });
});
