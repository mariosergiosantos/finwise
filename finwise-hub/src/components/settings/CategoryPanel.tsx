import { useState } from "react";
import { ChevronRight, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  useUserCategories,
  useCategoryVisibility,
  useCreateCategory,
  useUpdateCategory,
  useDeleteCategory,
  useToggleCategoryVisibility,
  type CategoryRuleType,
  type UserCategory,
} from "@/hooks/useUserCategories";
import { BUCKET_LABELS, RULE_TYPE_BUCKET, RULE_TYPE_OPTIONS } from "@/lib/income-plan";
import { cn } from "@/lib/utils";

const COLOR_PALETTE = [
  '#6366f1', '#f59e0b', '#10b981', '#ef4444',
  '#8b5cf6', '#06b6d4', '#f97316', '#64748b',
];

interface FormState {
  name: string;
  parentId: string | null;
  icon: string;
  color: string;
  ruleType: CategoryRuleType | null;
}

const DEFAULT_FORM: FormState = { name: '', parentId: null, icon: '', color: COLOR_PALETTE[0], ruleType: null };

function ruleTypeLabel(ruleType?: CategoryRuleType | null) {
  return ruleType ? BUCKET_LABELS[RULE_TYPE_BUCKET[ruleType]] : 'Sem tipo';
}

type Selection =
  | { type: 'system'; category: UserCategory }
  | { type: 'user'; category: UserCategory }
  | { type: 'new' };

export function CategoryPanel() {
  const { toast } = useToast();
  const { data: allCategories = [], isLoading } = useUserCategories();
  const { data: visibility = [] } = useCategoryVisibility();
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();
  const toggleVisibility = useToggleCategoryVisibility();

  const [selection, setSelection] = useState<Selection | null>(null);
  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // The API returns a tree (children[]); flatten one level so subcategories are reachable.
  const allFlat: UserCategory[] = [
    ...allCategories,
    ...allCategories.flatMap(c => c.children ?? []),
  ];
  const systemCategories = allFlat.filter(c => c.isSystem && !c.parentId);
  const userRootCategories = allFlat.filter(c => !c.isSystem && !c.parentId);
  const userCategories = allFlat.filter(c => !c.isSystem);

  const hiddenSet = new Set(visibility.filter(v => v.hidden).map(v => v.categoryId));

  function isHidden(id: string) {
    return hiddenSet.has(id);
  }

  function toggleExpand(id: string) {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  }

  function selectNew() {
    setSelection({ type: 'new' });
    setForm(DEFAULT_FORM);
  }

  function selectSystem(cat: UserCategory) {
    setSelection({ type: 'system', category: cat });
    setForm(DEFAULT_FORM);
  }

  function selectUser(cat: UserCategory) {
    setSelection({ type: 'user', category: cat });
    setForm({
      name: cat.name,
      parentId: cat.parentId ?? null,
      icon: cat.icon ?? '',
      color: cat.color ?? COLOR_PALETTE[0],
      ruleType: cat.ruleType ?? null,
    });
  }

  async function handleSave() {
    if (!form.name.trim()) {
      toast({ title: 'Informe o nome da categoria', variant: 'destructive' });
      return;
    }
    try {
      if (selection?.type === 'new') {
        await createCategory.mutateAsync({
          name: form.name,
          parentId: form.parentId || null,
          icon: form.icon || null,
          color: form.color || null,
          ruleType: form.ruleType,
        });
        toast({ title: 'Categoria criada!' });
      } else if (selection?.type === 'user') {
        await updateCategory.mutateAsync({
          id: selection.category.id,
          name: form.name,
          parentId: form.parentId || null,
          icon: form.icon || null,
          color: form.color || null,
          ruleType: form.ruleType,
        });
        toast({ title: 'Categoria atualizada!' });
      }
      setSelection(null);
      setForm(DEFAULT_FORM);
    } catch {
      toast({ title: 'Erro ao salvar', variant: 'destructive' });
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteCategory.mutateAsync(id);
      toast({ title: 'Categoria removida!' });
      setSelection(null);
    } catch (err: unknown) {
      const text = err instanceof Error ? err.message : '';
      const msg = text.includes('uso')
        ? 'Categoria em uso por transações existentes.'
        : text.includes('subcategorias')
          ? 'Exclua ou mova as subcategorias antes de excluir esta categoria.'
          : 'Erro ao remover.';
      toast({ title: msg, variant: 'destructive' });
    }
  }

  async function handleToggleVisibility(cat: UserCategory) {
    try {
      await toggleVisibility.mutateAsync({ id: cat.id, hidden: !isHidden(cat.id) });
    } catch {
      toast({ title: 'Erro ao alterar visibilidade', variant: 'destructive' });
    }
  }

  const isPending = createCategory.isPending || updateCategory.isPending;
  const selectedSystemId = selection?.type === 'system' ? selection.category.id : null;
  const selectedUserId = selection?.type === 'user' ? selection.category.id : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 min-h-[280px]">
      {/* Árvore */}
      <div className="border border-border rounded-lg p-3 flex flex-col gap-1 overflow-y-auto max-h-[420px]">
        {isLoading ? (
          <p className="text-sm text-muted-foreground p-2">Carregando...</p>
        ) : (
          <>
            {/* Categorias do sistema */}
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-1 mb-1">
              Sistema
            </p>
            {systemCategories.map(cat => {
              const allSubs = allFlat.filter(c => c.parentId === cat.id);
              const hasChildren = allSubs.length > 0;
              const isOpen = expanded.has(cat.id);
              return (
                <div key={cat.id}>
                  <button
                    onClick={() => selectSystem(cat)}
                    className={cn(
                      "flex items-center justify-between px-2 py-1.5 rounded-md text-sm w-full text-left transition-colors",
                      selectedSystemId === cat.id
                        ? "bg-accent border border-input"
                        : "hover:bg-muted",
                      isHidden(cat.id) && "opacity-40"
                    )}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      {hasChildren && (
                        <span
                          onClick={e => { e.stopPropagation(); toggleExpand(cat.id); }}
                          className="text-muted-foreground"
                        >
                          {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        </span>
                      )}
                      {cat.icon && <span>{cat.icon}</span>}
                      <span className="truncate">{cat.name}</span>
                    </span>
                  </button>
                  {isOpen && allSubs.map(sub => (
                    <button
                      key={sub.id}
                      onClick={sub.isSystem ? undefined : () => selectUser(sub)}
                      className={cn(
                        "flex items-center gap-1.5 pl-7 pr-2 py-1.5 rounded-md text-sm w-full text-left transition-colors",
                        !sub.isSystem && selectedUserId === sub.id
                          ? "bg-accent border border-input"
                          : !sub.isSystem ? "hover:bg-muted" : "cursor-default opacity-60"
                      )}
                    >
                      <span className="text-muted-foreground text-xs">└</span>
                      {sub.icon && <span>{sub.icon}</span>}
                      <span className="truncate">{sub.name}</span>
                    </button>
                  ))}
                </div>
              );
            })}

            {/* Categorias do usuário */}
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider px-1 mt-3 mb-1">
              Minhas categorias
            </p>
            {userRootCategories.length === 0 && (
              <p className="text-xs text-muted-foreground px-2 pb-1">Nenhuma categoria criada.</p>
            )}
            {userRootCategories.map(cat => {
              const hasChildren = (cat.children ?? []).length > 0;
              const isOpen = expanded.has(cat.id);
              return (
                <div key={cat.id}>
                  <button
                    onClick={() => selectUser(cat)}
                    className={cn(
                      "flex items-center justify-between px-2 py-1.5 rounded-md text-sm w-full text-left transition-colors",
                      selectedUserId === cat.id
                        ? "bg-accent border border-input"
                        : "hover:bg-muted"
                    )}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      {hasChildren && (
                        <span
                          onClick={e => { e.stopPropagation(); toggleExpand(cat.id); }}
                          className="text-muted-foreground"
                        >
                          {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        </span>
                      )}
                      {cat.icon && <span>{cat.icon}</span>}
                      {cat.color && (
                        <span className="h-2.5 w-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
                      )}
                      <span className="truncate">{cat.name}</span>
                    </span>
                  </button>
                  {isOpen && (cat.children ?? []).map(child => (
                    <button
                      key={child.id}
                      onClick={() => selectUser(child)}
                      className={cn(
                        "flex items-center gap-1.5 pl-7 pr-2 py-1.5 rounded-md text-sm w-full text-left transition-colors",
                        selectedUserId === child.id
                          ? "bg-accent border border-input"
                          : "hover:bg-muted"
                      )}
                    >
                      <span className="text-muted-foreground text-xs">└</span>
                      {child.icon && <span>{child.icon}</span>}
                      <span className="truncate">{child.name}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </>
        )}
        <Button variant="outline" size="sm" className="mt-auto w-full gap-1" onClick={selectNew}>
          <Plus className="h-3.5 w-3.5" /> Nova categoria
        </Button>
      </div>

      {/* Painel direito */}
      <div className="border border-border rounded-lg p-4">
        {!selection ? (
          <div className="flex items-center justify-center h-full min-h-[200px]">
            <p className="text-sm text-muted-foreground text-center">
              Selecione uma categoria ou crie uma nova.
            </p>
          </div>
        ) : selection.type === 'system' ? (
          <div className="space-y-4">
            <p className="text-sm font-semibold">{selection.category.name}</p>
            <p className="text-xs text-muted-foreground">Categoria do sistema — somente leitura.</p>
            <p className="text-xs text-muted-foreground">
              Tipo no plano: <span className="font-medium text-foreground">{ruleTypeLabel(selection.category.ruleType)}</span>
            </p>
            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <p className="text-sm font-medium">Visível nas transações</p>
                <p className="text-xs text-muted-foreground">
                  {isHidden(selection.category.id)
                    ? 'Oculta — não aparece nos filtros e formulários.'
                    : 'Visível — aparece nos filtros e formulários.'}
                </p>
              </div>
              <Switch
                checked={!isHidden(selection.category.id)}
                onCheckedChange={() => handleToggleVisibility(selection.category)}
                disabled={toggleVisibility.isPending}
              />
            </div>

            {/* Todas as subcategorias */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Subcategorias
              </p>
              {(() => {
                const catId = selection.category.id;
                const systemSubs = allFlat.filter(c => c.isSystem && c.parentId === catId);
                const userSubs = userCategories.filter(c => c.parentId === catId);
                const total = systemSubs.length + userSubs.length;
                return total === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhuma subcategoria.</p>
                ) : (
                  <div className="flex flex-col gap-1">
                    {systemSubs.map(sub => (
                      <div key={sub.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 opacity-60">
                        <span className="text-sm flex items-center gap-1.5">
                          {sub.icon && <span>{sub.icon}</span>}
                          <span>{sub.name}</span>
                        </span>
                        <span className="text-[10px] text-muted-foreground uppercase tracking-wide">sistema</span>
                      </div>
                    ))}
                    {userSubs.map(sub => (
                      <div key={sub.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                        <span className="text-sm flex items-center gap-1.5">
                          {sub.icon && <span>{sub.icon}</span>}
                          {sub.color && <span className="h-2 w-2 rounded-full flex-shrink-0" style={{ backgroundColor: sub.color }} />}
                          <span>{sub.name}</span>
                        </span>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => selectUser(sub)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                );
              })()}
              <Button
                variant="outline"
                size="sm"
                className="w-full gap-1"
                onClick={() => {
                  const parentId = selection.type === 'system' ? selection.category.id : null;
                  setSelection({ type: 'new' });
                  setForm({ ...DEFAULT_FORM, parentId });
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Criar subcategoria
              </Button>
            </div>
          </div>
        ) : (
          /* Formulário de criação/edição */
          <div className="space-y-4">
            <p className="text-sm font-semibold">
              {selection.type === 'new' ? 'Nova categoria' : 'Editar categoria'}
            </p>

            <div className="space-y-1.5">
              <Label htmlFor="cat-name">Nome</Label>
              <Input
                id="cat-name"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="Ex: Freelance"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Categoria pai</Label>
              <Select
                value={form.parentId ?? 'none'}
                onValueChange={v => setForm(f => ({ ...f, parentId: v === 'none' ? null : v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="— Nenhuma (raiz) —" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— Nenhuma (raiz) —</SelectItem>
                  {systemCategories.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Sistema</SelectLabel>
                      {systemCategories.map(c => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.icon ? `${c.icon} ` : ''}{c.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {userRootCategories.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>Minhas categorias</SelectLabel>
                      {userRootCategories
                        .filter(c => selection?.type !== 'user' || c.id !== selectedUserId)
                        .map(c => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.icon ? `${c.icon} ` : ''}{c.name}
                          </SelectItem>
                        ))}
                    </SelectGroup>
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cat-rule-type">Tipo no plano</Label>
              <Select
                value={form.ruleType ?? 'none'}
                onValueChange={v => setForm(f => ({ ...f, ruleType: v === 'none' ? null : (v as CategoryRuleType) }))}
              >
                <SelectTrigger id="cat-rule-type">
                  <SelectValue placeholder="Sem tipo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem tipo</SelectItem>
                  {RULE_TYPE_OPTIONS.map(option => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Em qual fatia da sua divisão da renda os gastos desta categoria entram, na tela de Análise.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cat-icon">Ícone (emoji)</Label>
                <Input
                  id="cat-icon"
                  value={form.icon}
                  onChange={e => setForm(f => ({ ...f, icon: e.target.value.slice(0, 2) }))}
                  placeholder="🏷️"
                  className="text-center text-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Cor</Label>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {COLOR_PALETTE.map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, color: c }))}
                      className={cn("h-6 w-6 rounded-full transition-transform", form.color === c && "ring-2 ring-offset-1 ring-foreground scale-110")}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <Button onClick={handleSave} disabled={isPending} className="flex-1">
                {isPending ? 'Salvando...' : 'Salvar'}
              </Button>
              <Button variant="outline" onClick={() => setSelection(null)}>Cancelar</Button>
              {selection.type === 'user' && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="icon" className="text-destructive hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Excluir categoria</AlertDialogTitle>
                      <AlertDialogDescription>
                        Tem certeza que deseja excluir esta categoria? Esta ação não pode ser desfeita.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive hover:bg-destructive/90"
                        onClick={() => selectedUserId && handleDelete(selectedUserId)}
                      >
                        Excluir
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
