import { SectionHeading } from "@/components/landing/SectionHeading";
import { FaqList } from "@/components/landing/FaqList";
import { HOME_FAQ } from "@/content/faq";

export function FAQSection() {
  return (
    <section id="faq" className="border-t">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16 lg:py-24">
        <SectionHeading eyebrow="FAQ" title="Perguntas frequentes" description="O que mais nos perguntam antes de começar." />
        <FaqList items={HOME_FAQ} />
      </div>
    </section>
  );
}
