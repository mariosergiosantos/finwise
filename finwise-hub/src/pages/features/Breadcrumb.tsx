import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

/** Trilha de navegação visível; espelha o `BreadcrumbList` dos dados estruturados. */
export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Trilha de navegação" className="text-sm text-muted-foreground">
      <ol className="m-0 flex list-none flex-wrap items-center gap-1.5 p-0">
        {items.map(({ label, to }, index) => (
          <li key={label} className="inline-flex items-center gap-1.5">
            {index > 0 && <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
            {to ? (
              <Link to={to} className="transition-colors hover:text-foreground">
                {label}
              </Link>
            ) : (
              <span aria-current="page" className="text-foreground">
                {label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
