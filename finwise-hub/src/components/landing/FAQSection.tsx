import { SectionHeading } from "@/components/landing/SectionHeading";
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
      "Não. O plano gratuito é permanente e não expira. Você pode usar o FinWise gratuitamente para sempre, com as funcionalidades disponíveis no plano.",
  },
  {
    id: "faq-2",
    question: "Meus dados financeiros estão seguros?",
    answer:
      "Todo o tráfego usa HTTPS, as senhas são guardadas com hash e o acesso aos dados é controlado e registrado em auditoria. Não vendemos seus dados: eles só são compartilhados com os operadores necessários para o serviço funcionar, como descrito na Política de Privacidade. E você pode exportar ou excluir tudo a qualquer momento (LGPD).",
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
      "Ainda não. Por enquanto o FinWise é um aplicativo web responsivo, otimizado para uso no navegador de celular ou desktop. O app nativo está no roadmap.",
  },
];

export function FAQSection() {
  return (
    <section id="faq" className="border-t">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16 lg:py-24">
        <SectionHeading eyebrow="FAQ" title="Perguntas frequentes" description="O que mais nos perguntam antes de começar." />

        <Accordion type="single" collapsible className="border-t">
          {FAQ_ITEMS.map(({ id, question, answer }) => (
            <AccordionItem key={id} value={id}>
              <AccordionTrigger className="py-5 text-left text-base font-medium text-foreground hover:no-underline">
                {question}
              </AccordionTrigger>
              <AccordionContent className="pb-5 text-sm leading-relaxed text-muted-foreground">
                {answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
