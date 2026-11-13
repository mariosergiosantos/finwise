export interface FaqItem {
  question: string;
  answer: string;
}

/**
 * Perguntas frequentes da landing. Fonte única para a tela (`FAQSection`) e para os
 * dados estruturados `FAQPage` da home: o Google exige que o texto do schema seja o
 * mesmo que a pessoa vê na página.
 */
export const HOME_FAQ: FaqItem[] = [
  {
    question: "O plano gratuito tem limite de tempo?",
    answer:
      "Não. O plano gratuito é permanente e não expira. Você pode usar o FinWise gratuitamente para sempre, com as funcionalidades disponíveis no plano.",
  },
  {
    question: "Meus dados financeiros estão seguros?",
    answer:
      "Todo o tráfego usa HTTPS, as senhas são guardadas com hash e o acesso aos dados é controlado e registrado em auditoria. Não vendemos seus dados: eles só são compartilhados com os operadores necessários para o serviço funcionar, como descrito na Política de Privacidade. E você pode exportar ou excluir tudo a qualquer momento (LGPD).",
  },
  {
    question: "Quais bancos são compatíveis com a importação?",
    answer:
      "Compatível com os principais bancos brasileiros: Itaú, Bradesco, Nubank, Inter, Santander, Caixa e mais. O formato CSV universal funciona com qualquer instituição.",
  },
  {
    question: "Posso cancelar minha assinatura a qualquer momento?",
    answer:
      "Sim, sem multa e sem burocracia. Ao cancelar, sua conta é convertida automaticamente para o plano gratuito e seus dados são preservados.",
  },
  {
    question: "O plano Família precisa ser da mesma família?",
    answer:
      "Não necessariamente. Você pode convidar qualquer pessoa — cônjuge, filhos adultos ou até amigos que queiram gerenciar finanças em grupo.",
  },
  {
    question: "Existe aplicativo mobile?",
    answer:
      "Ainda não. Por enquanto o FinWise é um aplicativo web responsivo, otimizado para uso no navegador de celular ou desktop. O app nativo está no roadmap.",
  },
];
