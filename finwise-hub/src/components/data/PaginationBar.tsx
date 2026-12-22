import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface PaginationBarProps {
  page: number;
  limit: number;
  total: number;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  limitOptions?: number[];
}

function getVisiblePages(page: number, pageCount: number): Array<number | "ellipsis-start" | "ellipsis-end"> {
  if (pageCount <= 5) return Array.from({ length: pageCount }, (_, index) => index + 1);

  const pages = new Set([1, pageCount, page - 1, page, page + 1].filter((value) => value >= 1 && value <= pageCount));
  const sorted = [...pages].sort((a, b) => a - b);
  const visible: Array<number | "ellipsis-start" | "ellipsis-end"> = [];

  sorted.forEach((value, index) => {
    if (index > 0 && value - sorted[index - 1] > 1) {
      visible.push(index === 1 ? "ellipsis-start" : "ellipsis-end");
    }
    visible.push(value);
  });

  return visible;
}

export function PaginationBar({
  page,
  limit,
  total,
  onPageChange,
  onLimitChange,
  limitOptions = [10, 20, 50, 100],
}: PaginationBarProps) {
  const pageCount = Math.ceil(total / limit);
  const currentPage = pageCount > 0 ? Math.min(Math.max(page, 1), pageCount) : 0;
  const firstItem = total === 0 ? 0 : (currentPage - 1) * limit + 1;
  const lastItem = Math.min(currentPage * limit, total);
  const visiblePages = getVisiblePages(currentPage, pageCount);

  return (
    <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 sm:justify-start sm:gap-4">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Mostrando {firstItem} a {lastItem} de {total}
        </p>
        <Select value={String(limit)} onValueChange={(value) => onLimitChange(Number(value))}>
          <SelectTrigger className="h-8 w-[110px] shrink-0 text-xs" aria-label="Itens por página">
            <SelectValue placeholder="Itens" />
          </SelectTrigger>
          <SelectContent>
            {limitOptions.map((option) => (
              <SelectItem key={option} value={String(option)}>{option} / pág</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Pagination className="mx-0 w-full max-w-full sm:w-auto">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              aria-disabled={currentPage <= 1}
              className={currentPage <= 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
            />
          </PaginationItem>
          {visiblePages.map((value) => (
            <PaginationItem key={value}>
              {typeof value === "number" ? (
                <PaginationLink
                  isActive={value === currentPage}
                  aria-label={`Página ${value}`}
                  onClick={() => onPageChange(value)}
                  className="cursor-pointer"
                >
                  {value}
                </PaginationLink>
              ) : (
                <PaginationEllipsis />
              )}
            </PaginationItem>
          ))}
          <PaginationItem>
            <PaginationNext
              onClick={() => onPageChange(Math.min(pageCount, currentPage + 1))}
              aria-disabled={currentPage === 0 || currentPage >= pageCount}
              className={currentPage === 0 || currentPage >= pageCount ? "pointer-events-none opacity-50" : "cursor-pointer"}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  );
}
