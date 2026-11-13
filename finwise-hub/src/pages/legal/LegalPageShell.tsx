import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface LegalPageShellProps {
  title: string;
  subtitle?: string;
  updatedAt: string;
  children: ReactNode;
}

export function LegalPageShell({ title, subtitle, updatedAt, children }: LegalPageShellProps) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 md:px-6">
          <Link to="/" className="text-base text-foreground">
            <Logo />
          </Link>
          <Button asChild variant="ghost" size="sm">
            <Link to="/" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 md:px-6">
        <div className="mb-6">
          <h1 className="font-heading text-3xl font-bold text-foreground md:text-4xl">{title}</h1>
          {subtitle && <p className="mt-2 text-muted-foreground">{subtitle}</p>}
          <p className="mt-3 text-xs text-muted-foreground">Última atualização: {updatedAt}</p>
        </div>

        <Card>
          <CardContent className="prose prose-sm max-w-none p-6 dark:prose-invert md:p-8 [&_h2]:mt-8 [&_h2]:font-heading [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_h3]:mt-6 [&_h3]:font-semibold [&_h3]:text-foreground [&_p]:text-sm [&_p]:leading-relaxed [&_p]:text-muted-foreground [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:text-sm [&_ul]:text-muted-foreground [&_li]:my-1 [&_a]:text-primary [&_a]:underline">
            {children}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
