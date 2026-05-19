import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useInstitutions, useCreateInstitution, useUpdateInstitution, useDeleteInstitution, INSTITUTION_TYPE_LABELS, type Institution, type InstitutionType } from "@/hooks/useInstitutions";
import { cn } from "@/lib/utils";

const COLOR_PALETTE = [
  '#6366f1', '#f59e0b', '#10b981', '#ef4444',
  '#8b5cf6', '#06b6d4', '#f97316', '#64748b',
];

interface FormState {
  name: string;
  type: InstitutionType;
  sigla: string;
  color: string;
}

const DEFAULT_FORM: FormState = {
  name: '',
  type: 'bank',
  sigla: '',
  color: COLOR_PALETTE[0],
};

export function InstitutionPanel() {
  const { toast } = useToast();
  const { data: institutions = [], isLoading } = useInstitutions();
  const createInstitution = useCreateInstitution();
  const updateInstitution = useUpdateInstitution();
  const deleteInstitution = useDeleteInstitution();

  const [selectedId, setSelectedId] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<FormState>(DEFAULT_FORM);

  function selectNew() {
    setSelectedId('new');
    setForm(DEFAULT_FORM);
  }

  function selectExisting(inst: Institution) {
    setSelectedId(inst.id);
    setForm({ name: inst.name, type: inst.type, sigla: inst.sigla, color: inst.color });
  }

  function clearSelection() {
    setSelectedId(null);
    setForm(DEFAULT_FORM);
  }

  async function handleSave() {
    if (!form.name.trim() || !form.sigla.trim()) {
      toast({ title: 'Preencha nome e sigla', variant: 'destructive' });
      return;
    }
    try {
      if (selectedId === 'new') {
        await createInstitution.mutateAsync(form);
        toast({ title: 'Instituição criada!' });
      } else if (selectedId) {
        await updateInstitution.mutateAsync({ id: selectedId, ...form });
        toast({ title: 'Instituição atualizada!' });
      }
      clearSelection();
    } catch {
      toast({ title: 'Erro ao salvar', variant: 'destructive' });
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteInstitution.mutateAsync(id);
      toast({ title: 'Instituição removida!' });
      clearSelection();
    } catch {
      toast({ title: 'Erro ao remover', variant: 'destructive' });
    }
  }

  const isPending = createInstitution.isPending || updateInstitution.isPending;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4 min-h-[220px]">
      {/* Lista */}
      <div className="border border-border rounded-lg p-3 flex flex-col gap-1">
        {isLoading ? (
          <p className="text-sm text-muted-foreground p-2">Carregando...</p>
        ) : institutions.length === 0 ? (
          <p className="text-sm text-muted-foreground p-2">Nenhuma instituição cadastrada.</p>
        ) : (
          institutions.map(inst => (
            <button
              key={inst.id}
              onClick={() => selectExisting(inst)}
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-md text-left text-sm transition-colors w-full",
                selectedId === inst.id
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
              <div className="min-w-0">
                <p className="font-medium truncate">{inst.name}</p>
                <p className="text-xs text-muted-foreground">{INSTITUTION_TYPE_LABELS[inst.type]}</p>
              </div>
            </button>
          ))
        )}
        <Button variant="outline" size="sm" className="mt-auto w-full gap-1" onClick={selectNew}>
          <Plus className="h-3.5 w-3.5" /> Nova instituição
        </Button>
      </div>

      {/* Formulário */}
      <div className="border border-border rounded-lg p-4">
        {!selectedId ? (
          <div className="flex items-center justify-center h-full min-h-[160px]">
            <p className="text-sm text-muted-foreground text-center">
              Selecione uma instituição ou crie uma nova.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm font-semibold">
              {selectedId === 'new' ? 'Nova instituição' : 'Editar instituição'}
            </p>

            <div className="space-y-1.5">
              <Label htmlFor="inst-name">Nome</Label>
              <Input
                id="inst-name"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="Ex: Nubank"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={form.type} onValueChange={v => setForm(f => ({ ...f, type: v as InstitutionType }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.entries(INSTITUTION_TYPE_LABELS) as [InstitutionType, string][]).map(([val, label]) => (
                    <SelectItem key={val} value={val}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="inst-sigla">Sigla (máx 3)</Label>
                <Input
                  id="inst-sigla"
                  value={form.sigla}
                  onChange={e => setForm(f => ({ ...f, sigla: e.target.value.slice(0, 3).toUpperCase() }))}
                  placeholder="Ex: NU"
                  className="text-center font-bold text-lg"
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

            {/* Preview do avatar */}
            {(form.sigla || form.name) && (
              <div className="flex items-center gap-2">
                <div
                  className="h-9 w-9 rounded-full flex items-center justify-center text-sm font-bold text-white"
                  style={{ backgroundColor: form.color }}
                >
                  {form.sigla || form.name.slice(0, 2).toUpperCase()}
                </div>
                <span className="text-sm text-muted-foreground">Prévia do avatar</span>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <Button onClick={handleSave} disabled={isPending} className="flex-1">
                {isPending ? 'Salvando...' : 'Salvar'}
              </Button>
              <Button variant="outline" onClick={clearSelection}>Cancelar</Button>
              {selectedId !== 'new' && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="icon" className="text-destructive hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Excluir instituição</AlertDialogTitle>
                      <AlertDialogDescription>
                        Tem certeza que deseja excluir esta instituição? Esta ação não pode ser desfeita.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive hover:bg-destructive/90"
                        onClick={() => handleDelete(selectedId!)}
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
