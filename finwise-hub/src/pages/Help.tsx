import { Mail } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useAuth } from "@/hooks/useAuth";
import { HELP_SECTIONS } from "@/content/help";
import { buildSupportMailto, getSupportEmail } from "@/lib/support";

export default function Help() {
  const { user } = useAuth();
  const supportEmail = getSupportEmail();

  return (
    <AppLayout title="Ajuda" subtitle="Respostas para as dúvidas mais comuns">
      <div className="mx-auto max-w-3xl space-y-8">
        {HELP_SECTIONS.map((section) => (
          <section key={section.title} aria-labelledby={`help-${section.title}`}>
            <h2 id={`help-${section.title}`} className="mb-2 font-heading text-base font-semibold">
              {section.title}
            </h2>
            <Accordion type="single" collapsible className="rounded-lg border px-4">
              {section.topics.map((topic) => (
                <AccordionItem key={topic.id} value={topic.id} className="last:border-b-0">
                  <AccordionTrigger className="text-left text-sm">{topic.question}</AccordionTrigger>
                  <AccordionContent className="space-y-2 text-sm text-muted-foreground">
                    {topic.answer.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </section>
        ))}

        {supportEmail && (
          <Card>
            <CardHeader>
              <CardTitle>Não encontrou o que procurava?</CardTitle>
              <CardDescription>
                Escreva para a gente. Se puder, conte o que você estava fazendo e o que aconteceu.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild className="gap-2">
                <a href={buildSupportMailto(supportEmail, user?.email)}>
                  <Mail className="h-4 w-4" aria-hidden />
                  Falar com o suporte
                </a>
              </Button>
              <p className="mt-2 text-xs text-muted-foreground">{supportEmail}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
