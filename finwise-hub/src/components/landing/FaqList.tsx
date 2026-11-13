import { ChevronDown } from "lucide-react";
import type { FaqItem } from "@/content/faq";
import { cn } from "@/lib/utils";

/**
 * Lista de perguntas frequentes com `<details>` nativo: as respostas ficam no HTML
 * (pré-renderizado inclusive), visíveis para buscadores e leitores de tela, e abrem
 * sem JavaScript. O texto é o mesmo dos dados estruturados `FAQPage`.
 */
export function FaqList({ items, className }: { items: FaqItem[]; className?: string }) {
  return (
    <div className={cn("border-t", className)}>
      {items.map(({ question, answer }) => (
        <details key={question} className="group border-b">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-left text-base font-medium text-foreground [&::-webkit-details-marker]:hidden">
            {question}
            <ChevronDown
              className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <p className="pb-5 text-sm leading-relaxed text-muted-foreground">{answer}</p>
        </details>
      ))}
    </div>
  );
}
