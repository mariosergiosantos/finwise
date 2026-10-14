import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import {
  useCreateInstitution,
  useDeleteInstitution,
  useUpdateInstitution,
  type Institution,
} from "@/hooks/useInstitutions";
import { cn } from "@/lib/utils";
import { InstitutionAvatar } from "./InstitutionAvatar";
import { INSTITUTION_COLORS, suggestSigla } from "./institution-utils";

interface InstitutionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Quando informada, o diálogo edita (e permite excluir); senão cria. */
  institution?: Institution | null;
  onSaved?: (institution: Institution) => void;
}

export function InstitutionDialog({ open, onOpenChange, institution, onSaved }: InstitutionDialogProps) {
  const { toast } = useToast();
  const createInstitution = useCreateInstitution();
  const updateInstitution = useUpdateInstitution();
  const deleteInstitution = useDeleteInstitution();

  const [name, setName] = useState("");
  const [sigla, setSigla] = useState("");
  const [siglaEdited, setSiglaEdited] = useState(false);
  const [color, setColor] = useState(INSTITUTION_COLORS[0]);

  useEffect(() => {
    if (!open) return;
    setName(institution?.name ?? "");
    setSigla(institution?.sigla ?? "");
    setSiglaEdited(!!institution);
    setColor(institution?.color ?? INSTITUTION_COLORS[0]);
  }, [open, institution]);

  const isPending = createInstitution.isPending || updateInstitution.isPending;

  const handleNameChange = (value: string) => {
    setName(value);
    if (!siglaEdited) setSigla(suggestSigla(value));
  };

  const handleSave = async () => {
    if (!name.trim() || !sigla.trim()) {
      toast({ title: "Preencha nome e sigla", variant: "destructive" });
      return;
    }

    const payload = { name: name.trim(), sigla: sigla.trim(), color };

    try {
      const saved = institution
        ? await updateInstitution.mutateAsync({ id: institution.id, ...payload })
        : await createInstitution.mutateAsync(payload);
      toast({ title: institution ? "Instituição atualizada!" : "Instituição criada!" });
      onSaved?.(saved);
      onOpenChange(false);
    } catch (error: unknown) {
      toast({
        title: "Erro ao salvar instituição",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  const handleDelete = async () => {
    if (!institution) return;

    try {
      await deleteInstitution.mutateAsync(institution.id);
      toast({ title: "Instituição excluída!" });
      onOpenChange(false);
    } catch (error: unknown) {
      toast({
        title: "Erro ao excluir instituição",
        description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
        variant: "destructive",
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading">{institution ? "Editar instituição" : "Nova instituição"}</DialogTitle>
          <DialogDescription>
            A instituição agrupa suas contas e cartões, como o Nubank com a conta e o cartão.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="institution-name">Nome</Label>
            <Input
              id="institution-name"
              placeholder="Ex.: Nubank"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="institution-sigla">Sigla (máx. 3)</Label>
              <Input
                id="institution-sigla"
                placeholder="Ex.: NU"
                className="text-center font-bold text-lg"
                value={sigla}
                onChange={(e) => {
                  setSiglaEdited(true);
                  setSigla(e.target.value.slice(0, 3).toUpperCase());
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Cor</Label>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {INSTITUTION_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={"Cor " + c}
                    onClick={() => setColor(c)}
                    className={cn(
                      "h-6 w-6 rounded-full transition-transform",
                      color === c && "ring-2 ring-offset-1 ring-foreground scale-110",
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          {(sigla || name) && (
            <div className="flex items-center gap-2">
              <InstitutionAvatar sigla={sigla || suggestSigla(name)} color={color} className="h-9 w-9 text-sm" />
              <span className="text-sm text-muted-foreground">Prévia do avatar</span>
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <Button onClick={handleSave} disabled={isPending} className="flex-1">
              {isPending ? "Salvando..." : "Salvar"}
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            {institution && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="Excluir instituição" className="text-destructive hover:text-destructive">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Excluir instituição</AlertDialogTitle>
                    <AlertDialogDescription>
                      Tem certeza que deseja excluir <strong>{institution.name}</strong>? Instituições com contas
                      vinculadas não podem ser excluídas — mova ou exclua as contas antes.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={handleDelete}>
                      Excluir
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
