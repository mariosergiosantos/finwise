import { cn } from "@/lib/utils";

/**
 * Monograma provisório do FinWise: um "F" desenhado com barras horizontais, como
 * linhas de um extrato. Usa `currentColor`, então a cor vem da classe de quem usa.
 * Proposta a ser refinada por design; a troca do desenho fica restrita a este arquivo.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" className={className}>
      <rect x="4" y="3" width="4" height="18" rx="1.5" />
      <rect x="4" y="3" width="16" height="4" rx="1.5" />
      <rect x="4" y="10.5" width="11" height="4" rx="1.5" />
      <rect x="17" y="10.5" width="3" height="4" rx="1.5" opacity="0.45" />
    </svg>
  );
}

interface LogoProps {
  /** `full`: monograma + nome. `mark`: só o monograma (ex.: sidebar recolhida). */
  variant?: "full" | "mark";
  className?: string;
  /** Classe de cor do monograma; por padrão, o acento da marca. */
  markClassName?: string;
}

export function Logo({ variant = "full", className, markClassName = "text-primary" }: LogoProps) {
  if (variant === "mark") {
    return (
      <span role="img" aria-label="FinWise" className={cn("inline-flex", className)}>
        <LogoMark className={cn("h-5 w-5", markClassName)} />
      </span>
    );
  }

  return (
    <span className={cn("inline-flex items-center gap-2 font-heading font-semibold tracking-tight", className)}>
      <LogoMark className={cn("h-[1.1em] w-[1.1em] shrink-0", markClassName)} />
      <span>FinWise</span>
    </span>
  );
}
