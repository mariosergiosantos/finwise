import { Skeleton } from "@/components/ui/skeleton";

interface ListSkeletonProps {
  rows?: number;
}

/**
 * Carregamento de listas e tabelas. O texto "Carregando..." fica só para leitores
 * de tela: a tela mostra a forma do conteúdo que vem a seguir.
 */
export function ListSkeleton({ rows = 5 }: ListSkeletonProps) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">Carregando...</span>
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className="h-10 w-full" />
      ))}
    </div>
  );
}
