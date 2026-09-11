import { useState } from "react";
import { toast } from "sonner";
import { useForm, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useDefaultCategories,
  useCreateDefaultCategory,
  useUpdateDefaultCategory,
  useDeleteDefaultCategory,
  type DefaultCategory,
} from "@/hooks/useDefaultCategories";
import { RoleGate } from "@/components/layout/RoleGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Pencil, Trash2, ChevronRight } from "lucide-react";

const categorySchema = z.object({
  name: z.string().min(1, "Nome obrigatório").max(100),
  parentId: z.string().uuid().optional().nullable(),
  ruleType: z.enum(["ESSENTIAL", "LIFESTYLE", "FINANCIAL_GOALS"]).optional().nullable(),
  transactionType: z.enum(["income", "expense"]).optional().nullable(),
  icon: z.string().max(10).optional().nullable(),
  color: z.string().max(20).optional().nullable(),
});

type CategoryForm = {
  name: string;
  parentId?: string | null;
  ruleType?: "ESSENTIAL" | "LIFESTYLE" | "FINANCIAL_GOALS" | null;
  transactionType?: "income" | "expense" | null;
  icon?: string | null;
  color?: string | null;
};

function CategoryDialog({
  open,
  onOpenChange,
  category,
  parentCategories,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  category?: DefaultCategory;
  parentCategories: DefaultCategory[];
}) {
  const createMutation = useCreateDefaultCategory();
  const updateMutation = useUpdateDefaultCategory(category?.id ?? "");
  const { register, handleSubmit, formState: { errors }, setValue, reset } = useForm<CategoryForm>({
    resolver: zodResolver(categorySchema) as never,
    defaultValues: category
      ? { name: category.name, parentId: category.parentId, ruleType: category.ruleType as CategoryForm["ruleType"], transactionType: category.transactionType as CategoryForm["transactionType"], icon: category.icon, color: category.color }
      : { ruleType: null, transactionType: null, parentId: null },
  });

  const onSubmit: SubmitHandler<CategoryForm> = async (data) => {
    try {
      if (category) {
        await updateMutation.mutateAsync(data);
        toast.success("Categoria atualizada");
      } else {
        await createMutation.mutateAsync(data as Omit<DefaultCategory, "id" | "isSystem" | "createdAt" | "updatedAt" | "children">);
        toast.success("Categoria criada");
      }
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar categoria");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? "Editar Categoria" : "Nova Categoria"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1">
            <Label>Nome</Label>
            <Input {...register("name")} />
            {errors.name && <p className="text-xs text-negative">{errors.name.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Categoria Pai (opcional)</Label>
            <Select
              defaultValue={category?.parentId ?? "none"}
              onValueChange={v => setValue("parentId", v === "none" ? null : v)}
            >
              <SelectTrigger><SelectValue placeholder="Sem pai (raiz)" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem pai (raiz)</SelectItem>
                {parentCategories.filter(p => p.id !== category?.id).map(p => (
                  <SelectItem key={p.id} value={p.id}>{p.icon} {p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Tipo de Transação</Label>
              <Select
                defaultValue={category?.transactionType ?? "none"}
                onValueChange={v => setValue("transactionType", v === "none" ? null : v as "income" | "expense")}
              >
                <SelectTrigger><SelectValue placeholder="Qualquer" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Qualquer</SelectItem>
                  <SelectItem value="income">Receita</SelectItem>
                  <SelectItem value="expense">Despesa</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Tipo de Regra</Label>
              <Select
                defaultValue={category?.ruleType ?? "none"}
                onValueChange={v => setValue("ruleType", v === "none" ? null : v as "ESSENTIAL" | "LIFESTYLE" | "FINANCIAL_GOALS")}
              >
                <SelectTrigger><SelectValue placeholder="Nenhuma" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhuma</SelectItem>
                  <SelectItem value="ESSENTIAL">Essencial</SelectItem>
                  <SelectItem value="LIFESTYLE">Estilo de Vida</SelectItem>
                  <SelectItem value="FINANCIAL_GOALS">Metas Financeiras</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Ícone</Label>
              <Input {...register("icon")} placeholder="🏠" maxLength={10} />
            </div>
            <div className="space-y-1">
              <Label>Cor</Label>
              <Input {...register("color")} placeholder="#4F46E5" maxLength={20} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
              {category ? "Salvar" : "Criar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CategoryRow({
  category,
  depth,
  allCategories,
  onEdit,
  onDelete,
}: {
  category: DefaultCategory;
  depth: number;
  allCategories: DefaultCategory[];
  onEdit: (c: DefaultCategory) => void;
  onDelete: (c: DefaultCategory) => void;
}) {
  const children = category.children ?? [];

  return (
    <>
      <tr className="border-b border-border hover:bg-muted/40 transition-colors">
        <td className="py-2 px-4 text-sm" style={{ paddingLeft: `${depth * 24 + 16}px` }}>
          <div className="flex items-center gap-2">
            {depth > 0 && <ChevronRight size={12} className="text-muted-foreground" />}
            <span>{category.icon}</span>
            <span className="font-medium">{category.name}</span>
          </div>
        </td>
        <td className="py-2 px-4 text-xs text-muted-foreground">
          {category.transactionType === "income" ? "Receita" : category.transactionType === "expense" ? "Despesa" : "—"}
        </td>
        <td className="py-2 px-4">
          {category.ruleType && (
            <Badge variant="outline" className="text-xs">{category.ruleType}</Badge>
          )}
        </td>
        <td className="py-2 px-4">
          {category.color && (
            <span className="inline-block w-4 h-4 rounded" style={{ backgroundColor: category.color }} />
          )}
        </td>
        <td className="py-2 px-4">
          <RoleGate roles={["SUPERADMIN"]}>
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => onEdit(category)}>
                <Pencil size={13} />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onDelete(category)} className="text-negative hover:text-negative">
                <Trash2 size={13} />
              </Button>
            </div>
          </RoleGate>
        </td>
      </tr>
      {children.map(child => (
        <CategoryRow
          key={child.id}
          category={child}
          depth={depth + 1}
          allCategories={allCategories}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </>
  );
}

export default function DefaultCategoriesPage() {
  const { data: categories, isLoading } = useDefaultCategories();
  const deleteMutation = useDeleteDefaultCategory();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editCategory, setEditCategory] = useState<DefaultCategory | undefined>();
  const [deleteCategory, setDeleteCategory] = useState<DefaultCategory | undefined>();

  const rootCategories = categories?.filter(c => !c.parentId) ?? [];

  const handleDelete = async () => {
    if (!deleteCategory) return;
    try {
      await deleteMutation.mutateAsync(deleteCategory.id);
      toast.success("Categoria excluída");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir categoria");
    }
    setDeleteCategory(undefined);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-heading font-semibold">Categorias Padrão</h1>
        <RoleGate roles={["SUPERADMIN"]}>
          <Button onClick={() => { setEditCategory(undefined); setDialogOpen(true); }} size="sm" className="gap-2">
            <Plus size={16} /> Nova Categoria
          </Button>
        </RoleGate>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Carregando...</p>
      ) : (
        <div className="border border-border rounded-lg overflow-hidden">
          <table className="w-full">
            <thead className="bg-muted/50">
              <tr>
                <th className="py-2 px-4 text-xs text-left font-medium text-muted-foreground">Nome</th>
                <th className="py-2 px-4 text-xs text-left font-medium text-muted-foreground">Tipo</th>
                <th className="py-2 px-4 text-xs text-left font-medium text-muted-foreground">Regra</th>
                <th className="py-2 px-4 text-xs text-left font-medium text-muted-foreground">Cor</th>
                <th className="py-2 px-4" />
              </tr>
            </thead>
            <tbody>
              {rootCategories.map(cat => (
                <CategoryRow
                  key={cat.id}
                  category={cat}
                  depth={0}
                  allCategories={categories ?? []}
                  onEdit={c => { setEditCategory(c); setDialogOpen(true); }}
                  onDelete={setDeleteCategory}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RoleGate roles={["SUPERADMIN"]}>
        <CategoryDialog
          key={editCategory?.id ?? 'new'}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          category={editCategory}
          parentCategories={categories?.filter(c => !c.parentId) ?? []}
        />
      </RoleGate>

      <AlertDialog open={!!deleteCategory} onOpenChange={open => !open && setDeleteCategory(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir categoria?</AlertDialogTitle>
            <AlertDialogDescription>
              A categoria "{deleteCategory?.name}" será removida. A operação falhará se houver subcategorias ou transações vinculadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
