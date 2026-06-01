import { useState } from "react";
import { toast } from "sonner";
import { useFeatures, useCreateFeature, useUpdateFeature, useDeleteFeature, type Feature, type FeatureType } from "@/hooks/useFeatures";
import { RoleGate } from "@/components/layout/RoleGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Pencil } from "lucide-react";

function FeatureDialog({ open, onOpenChange, feature }: { open: boolean; onOpenChange: (v: boolean) => void; feature?: Feature }) {
  const createMutation = useCreateFeature();
  const updateMutation = useUpdateFeature(feature?.id ?? "");
  const [key, setKey] = useState(feature?.key ?? "");
  const [label, setLabel] = useState(feature?.label ?? "");
  const [type, setType] = useState<FeatureType>(feature?.type ?? "BOOLEAN");
  const [unit, setUnit] = useState(feature?.unit ?? "");
  const [sortOrder, setSortOrder] = useState(String(feature?.sortOrder ?? 0));

  const handleSave = async () => {
    const payload = { key: key.trim(), label: label.trim(), type, unit: unit.trim() || undefined, sortOrder: Number(sortOrder) || 0 };
    try {
      if (feature) {
        await updateMutation.mutateAsync(payload);
        toast.success("Feature atualizada");
      } else {
        await createMutation.mutateAsync(payload);
        toast.success("Feature criada");
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar feature");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{feature ? "Editar Feature" : "Nova Feature"}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label>Key (identificador do gate)</Label>
            <Input value={key} onChange={e => setKey(e.target.value)} placeholder="ex: ai_categorization" />
          </div>
          <div className="space-y-1">
            <Label>Rótulo</Label>
            <Input value={label} onChange={e => setLabel(e.target.value)} placeholder="ex: Categorização com IA" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Tipo</Label>
              <Select value={type} onValueChange={v => setType(v as FeatureType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="BOOLEAN">Liga/Desliga</SelectItem>
                  <SelectItem value="LIMIT">Numérica (limite)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Unidade (só LIMIT)</Label>
              <Input value={unit} onChange={e => setUnit(e.target.value)} placeholder="transações/mês" disabled={type !== "LIMIT"} />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Ordem</Label>
            <Input type="number" value={sortOrder} onChange={e => setSortOrder(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSave} disabled={createMutation.isPending || updateMutation.isPending || !key.trim() || !label.trim()}>
            {feature ? "Salvar" : "Criar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function FeaturesPage() {
  const { data: features, isLoading } = useFeatures();
  const deleteMutation = useDeleteFeature();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editFeature, setEditFeature] = useState<Feature | undefined>();
  const [deleteFeature, setDeleteFeature] = useState<Feature | undefined>();

  const handleDelete = async () => {
    if (!deleteFeature) return;
    try {
      await deleteMutation.mutateAsync(deleteFeature.id);
      toast.success("Feature excluída");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir");
    }
    setDeleteFeature(undefined);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-heading font-semibold">Catálogo de Features</h1>
        <RoleGate roles={["SUPERADMIN"]}>
          <Button onClick={() => { setEditFeature(undefined); setDialogOpen(true); }} size="sm" className="gap-2">
            <Plus size={16} /> Nova Feature
          </Button>
        </RoleGate>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Carregando...</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Key</TableHead>
              <TableHead>Rótulo</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Unidade</TableHead>
              <TableHead>Ordem</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {features?.map(f => (
              <TableRow key={f.id}>
                <TableCell className="font-mono text-xs">{f.key}</TableCell>
                <TableCell className="text-sm">{f.label}</TableCell>
                <TableCell><Badge variant="outline">{f.type === "LIMIT" ? "Numérica" : "Liga/Desliga"}</Badge></TableCell>
                <TableCell className="text-sm text-muted-foreground">{f.unit ?? "—"}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{f.sortOrder}</TableCell>
                <TableCell>
                  <RoleGate roles={["SUPERADMIN"]}>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" onClick={() => { setEditFeature(f); setDialogOpen(true); }}><Pencil size={13} /></Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeleteFeature(f)} className="text-negative hover:text-negative text-xs">Excluir</Button>
                    </div>
                  </RoleGate>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <RoleGate roles={["SUPERADMIN"]}>
        <FeatureDialog key={editFeature?.id ?? "new"} open={dialogOpen} onOpenChange={setDialogOpen} feature={editFeature} />
      </RoleGate>

      <AlertDialog open={!!deleteFeature} onOpenChange={open => !open && setDeleteFeature(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir feature?</AlertDialogTitle>
            <AlertDialogDescription>
              A feature "{deleteFeature?.label}" ({deleteFeature?.key}) será removida de TODOS os planos. Se houver um gate no backend usando essa key, o acesso passará a ser negado. Confirmar?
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
