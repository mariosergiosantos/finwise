import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const FAQ_ITEMS = [
  {
    id: "faq-1",
    question: "O plano gratuito tem limite de tempo?",
    answer:
      "Não. O plano gratuito é permanente e não expira. Você pode usar o FinWise Hub gratuitamente para sempre, com as funcionalidades disponíveis no plano.",
  },
  {
    id: "faq-2",
    question: "Meus dados financeiros estão seguros?",
    answer:
      "Sim. Utilizamos criptografia em trânsito e em repouso. Seus dados nunca são compartilhados com terceiros e você pode solicitar a exclusão completa a qualquer momento (LGPD).",
  },
  {
    id: "faq-3",
    question: "Quais bancos são compatíveis com a importação?",
    answer:
      "Compatível com os principais bancos brasileiros: Itaú, Bradesco, Nubank, Inter, Santander, Caixa e mais. O formato CSV universal funciona com qualquer instituição.",
  },
  {
    id: "faq-4",
    question: "Posso cancelar minha assinatura a qualquer momento?",
    answer:
      "Sim, sem multa e sem burocracia. Ao cancelar, sua conta é convertida automaticamente para o plano gratuito e seus dados são preservados.",
  },
  {
    id: "faq-5",
    question: "O plano Família precisa ser da mesma família?",
    answer:
      "Não necessariamente. Você pode convidar qualquer pessoa — cônjuge, filhos adultos ou até amigos que queiram gerenciar finanças em grupo.",
  },
  {
    id: "faq-6",
    question: "Existe aplicativo mobile?",
    answer:
      "Ainda não. Por enquanto o FinWise Hub é um aplicativo web responsivo, otimizado para uso no navegador de celular ou desktop. O app nativo está no roadmap.",
  },
];

export function FAQSection() {
  return (
    <section
      id="faq"
      className="px-8 md:px-16 py-20 text-center"
      style={{ background: "linear-gradient(180deg, #060B18, #0A1020)" }}
    >
      <span className="inline-block mb-4 px-4 py-1 rounded-full border border-[#38B6E8]/20 bg-[#38B6E8]/8 text-[#38B6E8] text-[11px] font-semibold tracking-widest uppercase">
        ❓ FAQ
      </span>
      <h2 className="font-sans text-[clamp(28px,4vw,40px)] font-extrabold tracking-[-1px] leading-[1.15] mb-4">
        Perguntas frequentes
      </h2>
      <p className="text-white/50 text-base leading-relaxed max-w-[520px] mx-auto mb-10">
        Tire suas dúvidas sobre o FinWise Hub.
      </p>

      <Accordion
        type="single"
        collapsible
        className="max-w-2xl mx-auto text-left space-y-2"
      >
        {FAQ_ITEMS.map(({ id, question, answer }) => (
          <AccordionItem
            key={id}
            value={id}
            className="bg-white/[0.03] border border-white/[0.07] rounded-xl px-5 overflow-hidden"
          >
            <AccordionTrigger className="text-[14px] font-semibold text-white/85 hover:text-white hover:no-underline py-4">
              {question}
            </AccordionTrigger>
            <AccordionContent className="text-[13px] text-white/45 leading-relaxed pb-4">
              {answer}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
