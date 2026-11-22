import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { nextSort, type TransactionSort, type TransactionSortField } from "@/lib/transaction-filters";

interface SortableHeaderProps {
  label: string;
  field: TransactionSortField;
  sort: TransactionSort;
  onSort: (sort: TransactionSort) => void;
  align?: "left" | "right";
}

/** Cabeçalho de coluna clicável: o primeiro clique ordena pelo campo, os seguintes invertem a direção. */
export function SortableHeader({ label, field, sort, onSort, align = "left" }: SortableHeaderProps) {
  const active = sort.field === field;
  const Icon = !active ? ArrowUpDown : sort.direction === "asc" ? ArrowUp : ArrowDown;

  return (
    <th
      scope="col"
      aria-sort={!active ? "none" : sort.direction === "asc" ? "ascending" : "descending"}
      className={`px-4 py-3 text-xs font-medium text-muted-foreground ${align === "right" ? "text-right" : "text-left"}`}
    >
      <button
        type="button"
        title={`Ordenar por ${label.toLowerCase()}`}
        onClick={() => onSort(nextSort(sort, field))}
        className={`inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ${active ? "text-foreground" : ""}`}
      >
        {label}
        <Icon className={`h-3 w-3 ${active ? "" : "opacity-50"}`} aria-hidden="true" />
      </button>
    </th>
  );
}

/** Campo e direção juntos, no texto que a pessoa lê ("Valor (menor)"). */
const SORT_CHOICES: { value: string; label: string; sort: TransactionSort }[] = [
  { value: "date-desc", label: "Data (mais recente)", sort: { field: "date", direction: "desc" } },
  { value: "date-asc", label: "Data (mais antiga)", sort: { field: "date", direction: "asc" } },
  { value: "amount-desc", label: "Valor (maior)", sort: { field: "amount", direction: "desc" } },
  { value: "amount-asc", label: "Valor (menor)", sort: { field: "amount", direction: "asc" } },
  { value: "description-asc", label: "Descrição (A-Z)", sort: { field: "description", direction: "asc" } },
  { value: "description-desc", label: "Descrição (Z-A)", sort: { field: "description", direction: "desc" } },
  { value: "category-asc", label: "Categoria (A-Z)", sort: { field: "category", direction: "asc" } },
  { value: "category-desc", label: "Categoria (Z-A)", sort: { field: "category", direction: "desc" } },
  { value: "account-asc", label: "Conta (A-Z)", sort: { field: "account", direction: "asc" } },
  { value: "account-desc", label: "Conta (Z-A)", sort: { field: "account", direction: "desc" } },
];

interface MobileSortSelectProps {
  sort: TransactionSort;
  onSort: (sort: TransactionSort) => void;
}

/** No celular a lista é de cartões e não há cabeçalho para clicar: a ordenação vira um seletor. */
export function MobileSortSelect({ sort, onSort }: MobileSortSelectProps) {
  return (
    <Select
      value={`${sort.field}-${sort.direction}`}
      onValueChange={value => {
        const choice = SORT_CHOICES.find(item => item.value === value);
        if (choice) onSort(choice.sort);
      }}
    >
      <SelectTrigger className="h-8 w-auto min-w-[170px] text-[13px]" aria-label="Ordenar por">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {SORT_CHOICES.map(choice => (
          <SelectItem key={choice.value} value={choice.value}>{choice.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
