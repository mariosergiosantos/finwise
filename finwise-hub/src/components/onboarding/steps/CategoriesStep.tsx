import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useUserCategories } from "@/hooks/useUserCategories";

const RULE_EXPLAINER = [
  { label: "50% Essencial", description: "Moradia, transporte, saúde — o que não dá para cortar." },
  { label: "30% Estilo de vida", description: "Restaurante, lazer, compras — o que você escolhe gastar." },
  { label: "20% Financeiro", description: "Poupança, investimentos e quitação de dívidas." },
];

export function CategoriesStep({ onDone }: { onDone: () => void }) {
  const { data: categories, isLoading } = useUserCategories();
  const rootCategories = (categories ?? []).slice(0, 8);

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        {RULE_EXPLAINER.map((item) => (
          <div key={item.label} className="rounded-lg border p-3">
            <p className="text-sm font-semibold text-foreground">{item.label}</p>
            <p className="text-xs text-muted-foreground">{item.description}</p>
          </div>
        ))}
      </div>

      <div>
        <p className="text-sm font-medium text-foreground mb-2">Já disponíveis para você</p>
        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : rootCategories.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma categoria encontrada.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {rootCategories.map((category) => (
              <Badge key={category.id} variant="secondary">{category.name}</Badge>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground mt-3">
          Quer ajustar? Em Configurações → Personalização você cria categorias próprias e esconde as que não usa.
        </p>
      </div>

      <Button className="w-full" onClick={onDone}>Entendi</Button>
    </div>
  );
}
