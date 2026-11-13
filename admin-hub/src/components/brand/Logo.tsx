import { cn } from "@/lib/utils";

/**
 * Monograma do FinWise: "fw" minúsculo em um traço contínuo. O traço do "f" desce e vira
 * o "w", que termina em alta, como a linha de um gráfico. Usa `currentColor`, então a cor
 * vem da classe de quem usa. O traço é um pouco mais grosso que o da arte de apresentação
 * (5,5) para continuar nítido nos tamanhos de interface (16 a 24 px).
 * Mantenha este arquivo igual em `admin-hub/src/components/brand/Logo.tsx`; o mesmo desenho
 * está em `public/favicon.svg` e nos PNGs de `public/` (gerados a partir dele).
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M12 41V16a9 9 0 0 1 9-9h2" />
      <path d="M5 22H20l5.5 19 5.5-13 5.5 13L43 16" />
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
