import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  useInstitutions,
  useCreateInstitution,
  useUpdateInstitution,
  useDeleteInstitution,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
  INSTITUTION_TYPE_LABELS,
  type Institution,
  type InstitutionProduct,
  type InstitutionType,
} from "@/hooks/useInstitutions";
import { cn } from "@/lib/utils";
import { UpgradeRequiredCard } from "@/components/UpgradeRequiredCard";
import { isUpgradeRequiredError } from "@/lib/plan-gate";

const COLOR_PALETTE = [
  '#6366f1', '#f59e0b', '#10b981', '#ef4444',
  '#8b5cf6', '#06b6d4', '#f97316', '#64748b',
];

interface InstFormState { name: string; sigla: string; color: string; }
interface ProdFormState { type: InstitutionType; nickname: string; }

const DEFAULT_INST: InstFormState = { name: '', sigla: '', color: COLOR_PALETTE[0] };
const DEFAULT_PROD: ProdFormState = { type: 'bank', nickname: '' };

type Selection =
  | { kind: 'institution'; institution: Institution }
  | { kind: 'product'; institution: Institution; product: InstitutionProduct }
  | { kind: 'new-institution' }
  | { kind: 'new-product'; institutionId: string }
  | null;

export function InstitutionPanel() {
  const { toast } = useToast();
  const { data: institutions = [], isLoading, error } = useInstitutions();
  const createInstitution = useCreateInstitution();
  const updateInstitution = useUpdateInstitution();
  const deleteInstitution = useDeleteInstitution();
  const createProduct     = useCreateProduct();
  const updateProduct     = useUpdateProduct();
  const deleteProduct     = useDeleteProduct();

  const [selection, setSelection] = useState<Selection>(null);
  const [instForm, setInstForm]   = useState<InstFormState>(DEFAULT_INST);
  const [prodForm, setProdForm]   = useState<ProdFormState>(DEFAULT_PROD);

  function selectInstitution(inst: Institution) {
    setSelection({ kind: 'institution', institution: inst });
    setInstForm({ name: inst.name, sigla: inst.sigla, color: inst.color });
  }

  function selectProduct(inst: Institution, prod: InstitutionProduct) {
    setSelection({ kind: 'product', institution: inst, product: prod });
    setProdForm({ type: prod.type, nickname: prod.nickname ?? '' });
  }

  function selectNewInstitution() {
    setSelection({ kind: 'new-institution' });
    setInstForm(DEFAULT_INST);
  }

  function selectNewProduct(institutionId: string) {
    setSelection({ kind: 'new-product', institutionId });
    setProdForm(DEFAULT_PROD);
  }

  async function handleSaveInstitution() {
    if (!instForm.name.trim() || !instForm.sigla.trim()) {
      toast({ title: 'Preencha nome e sigla', variant: 'destructive' });
      return;
    }
    try {
      if (selection?.kind === 'new-institution') {
        await createInstitution.mutateAsync(instForm);
        toast({ title: 'Instituição criada!' });
      } else if (selection?.kind === 'institution') {
        await updateInstitution.mutateAsync({ id: selection.institution.id, ...instForm });
        toast({ title: 'Instituição atualizada!' });
      }
      setSelection(null);
    } catch {
      toast({ title: 'Erro ao salvar', variant: 'destructive' });
    }
  }

  async function handleDeleteInstitution(id: string) {
    try {
      await deleteInstitution.mutateAsync(id);
      toast({ title: 'Instituição removida!' });
      setSelection(null);
    } catch {
      toast({ title: 'Erro ao remover', variant: 'destructive' });
    }
  }

  async function handleSaveProduct() {
    try {
      if (selection?.kind === 'new-product') {
        await createProduct.mutateAsync({
          institutionId: selection.institutionId,
          type: prodForm.type,
          nickname: prodForm.nickname || undefined,
        });
        toast({ title: 'Produto adicionado!' });
      } else if (selection?.kind === 'product') {
        await updateProduct.mutateAsync({
          institutionId: selection.institution.id,
          productId: selection.product.id,
          type: prodForm.type,
          nickname: prodForm.nickname || undefined,
        });
        toast({ title: 'Produto atualizado!' });
      }
      setSelection(null);
    } catch {
      toast({ title: 'Erro ao salvar produto', variant: 'destructive' });
    }
  }

  async function handleDeleteProduct(institutionId: string, productId: string) {
    try {
      await deleteProduct.mutateAsync({ institutionId, productId });
      toast({ title: 'Produto removido!' });
      setSelection(null);
    } catch {
      toast({ title: 'Erro ao remover produto', variant: 'destructive' });
    }
  }

  // Instituições só servem a investimentos e financiamentos, do plano pago. Com o 402 do
  // wealth-service a lista ficaria vazia como se nada tivesse sido cadastrado.
  if (isUpgradeRequiredError(error)) {
    return (
      <UpgradeRequiredCard
        title="Instituições disponíveis nos planos pagos"
        description="As instituições organizam seus investimentos e financiamentos, que fazem parte dos planos pagos. Faça upgrade para cadastrá-las."
      />
    );
  }

  const isInstPending = createInstitution.isPending || updateInstitution.isPending;
  const isProdPending = createProduct.isPending || updateProduct.isPending;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 min-h-[220px]">
      {/* Lista */}
      <div className="border border-border rounded-lg p-3 flex flex-col gap-0.5 overflow-y-auto max-h-[420px]">
        {isLoading ? (
          <p className="text-sm text-muted-foreground p-2">Carregando...</p>
        ) : institutions.length === 0 ? (
          <p className="text-sm text-muted-foreground p-2">Nenhuma instituição cadastrada.</p>
        ) : (
          institutions.map(inst => (
            <div key={inst.id}>
              <button
                onClick={() => selectInstitution(inst)}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-md text-left text-sm transition-colors w-full",
                  selection !== null && 'kind' in selection && selection.kind === 'institution' && selection.institution.id === inst.id
                    ? "bg-primary/10 border border-primary/30"
                    : "hover:bg-muted"
                )}
              >
                <div
                  className="h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                  style={{ backgroundColor: inst.color }}
                >
                  {inst.sigla}
                </div>
                <span className="font-medium truncate">{inst.name}</span>
              </button>
              {inst.products.map(prod => (
                <button
                  key={prod.id}
                  onClick={() => selectProduct(inst, prod)}
                  className={cn(
                    "flex items-center gap-2 pl-14 pr-3 py-1.5 rounded-md text-left text-xs transition-colors w-full",
                    selection !== null && 'kind' in selection && selection.kind === 'product' && selection.product.id === prod.id
                      ? "bg-primary/10 border border-primary/30 text-foreground"
                      : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  <span className="truncate">
                    {INSTITUTION_TYPE_LABELS[prod.type]}
                    {prod.nickname && <span className="opacity-60"> · {prod.nickname}</span>}
                  </span>
                </button>
              ))}
              <button
                onClick={() => selectNewProduct(inst.id)}
                className="flex items-center gap-1 pl-14 pr-3 py-1 rounded-md text-left text-xs transition-colors w-full text-muted-foreground hover:text-primary hover:bg-muted"
              >
                <Plus className="h-3 w-3" /> Adicionar produto
              </button>
            </div>
          ))
        )}
        <Button variant="outline" size="sm" className="mt-auto w-full gap-1" onClick={selectNewInstitution}>
          <Plus className="h-3.5 w-3.5" /> Nova instituição
        </Button>
      </div>

      {/* Painel direito */}
      <div className="border border-border rounded-lg p-4">
        {!selection ? (
          <div className="flex items-center justify-center h-full min-h-[160px]">
            <p className="text-sm text-muted-foreground text-center">Selecione uma instituição ou crie uma nova.</p>
          </div>
        ) : selection.kind === 'new-institution' || selection.kind === 'institution' ? (
          <div className="space-y-4">
            <p className="text-sm font-semibold">
              {selection.kind === 'new-institution' ? 'Nova instituição' : 'Editar instituição'}
            </p>

            <div className="space-y-1.5">
              <Label htmlFor="inst-name">Nome</Label>
              <Input id="inst-name" value={instForm.name} onChange={e => setInstForm(f => ({ ...f, name: e.target.value }))} placeholder="Ex: Nubank" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="inst-sigla">Sigla (máx 3)</Label>
                <Input
                  id="inst-sigla"
                  value={instForm.sigla}
                  onChange={e => setInstForm(f => ({ ...f, sigla: e.target.value.slice(0, 3).toUpperCase() }))}
                  placeholder="Ex: NU"
                  className="text-center font-bold text-lg"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Cor</Label>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {COLOR_PALETTE.map(c => (
                    <button key={c} type="button" onClick={() => setInstForm(f => ({ ...f, color: c }))}
                      className={cn("h-6 w-6 rounded-full transition-transform", instForm.color === c && "ring-2 ring-offset-1 ring-foreground scale-110")}
                      style={{ backgroundColor: c }} />
                  ))}
                </div>
              </div>
            </div>

            {(instForm.sigla || instForm.name) && (
              <div className="flex items-center gap-2">
                <div className="h-9 w-9 rounded-full flex items-center justify-center text-sm font-bold text-white" style={{ backgroundColor: instForm.color }}>
                  {instForm.sigla || instForm.name.slice(0, 2).toUpperCase()}
                </div>
                <span className="text-sm text-muted-foreground">Prévia do avatar</span>
              </div>
            )}

            {selection.kind === 'institution' && (
              <div className="space-y-2 pt-1 border-t border-border">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider pt-3">Produtos</p>
                {selection.institution.products.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nenhum produto cadastrado.</p>
                ) : (
                  selection.institution.products.map(prod => (
                    <div key={prod.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                      <span className="text-sm">
                        {INSTITUTION_TYPE_LABELS[prod.type]}
                        {prod.nickname && <span className="text-muted-foreground text-xs"> · {prod.nickname}</span>}
                      </span>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => selectProduct(selection.institution, prod)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Excluir produto</AlertDialogTitle>
                              <AlertDialogDescription>Deseja remover este produto da instituição?</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction className="bg-destructive hover:bg-destructive/90"
                                onClick={() => handleDeleteProduct(selection.institution.id, prod.id)}>
                                Excluir
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  ))
                )}
                <Button variant="outline" size="sm" className="w-full gap-1" onClick={() => selectNewProduct(selection.institution.id)}>
                  <Plus className="h-3.5 w-3.5" /> Adicionar produto
                </Button>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <Button onClick={handleSaveInstitution} disabled={isInstPending} className="flex-1">
                {isInstPending ? 'Salvando...' : 'Salvar'}
              </Button>
              <Button variant="outline" onClick={() => setSelection(null)}>Cancelar</Button>
              {selection.kind === 'institution' && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="icon" className="text-destructive hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Excluir instituição</AlertDialogTitle>
                      <AlertDialogDescription>Tem certeza? Todos os produtos cadastrados também serão removidos.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction className="bg-destructive hover:bg-destructive/90"
                        onClick={() => handleDeleteInstitution(selection.institution.id)}>
                        Excluir
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm font-semibold">
              {selection.kind === 'new-product' ? 'Novo produto' : 'Editar produto'}
            </p>

            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={prodForm.type} onValueChange={v => setProdForm(f => ({ ...f, type: v as InstitutionType }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.entries(INSTITUTION_TYPE_LABELS) as [InstitutionType, string][]).map(([val, label]) => (
                    <SelectItem key={val} value={val}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prod-nickname">Apelido (opcional)</Label>
              <Input id="prod-nickname" value={prodForm.nickname}
                onChange={e => setProdForm(f => ({ ...f, nickname: e.target.value }))}
                placeholder="Ex: Cartão Roxo, Conta PJ" />
            </div>

            <div className="flex gap-2 pt-1">
              <Button onClick={handleSaveProduct} disabled={isProdPending} className="flex-1">
                {isProdPending ? 'Salvando...' : 'Salvar'}
              </Button>
              <Button variant="outline" onClick={() => setSelection(null)}>Cancelar</Button>
              {selection.kind === 'product' && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="icon" className="text-destructive hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Excluir produto</AlertDialogTitle>
                      <AlertDialogDescription>Deseja remover este produto?</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction className="bg-destructive hover:bg-destructive/90"
                        onClick={() => handleDeleteProduct(selection.institution.id, selection.product.id)}>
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
