import { useState } from "react";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCreateInstitution, useInstitutions } from "@/hooks/useInstitutions";
import { useToast } from "@/hooks/use-toast";
import { availableCatalogBanks } from "@/lib/bank-catalog";
import { InstitutionAvatar } from "./InstitutionAvatar";
import { InstitutionDialog } from "./InstitutionDialog";

const NONE = "__none__";
const NEW = "__new__";
const CATALOG_PREFIX = "catalog:";

interface InstitutionSelectProps {
  value: string | null;
  onChange: (institutionId: string | null) => void;
  id?: string;
  /** Obrigatória: sem a opção "Sem instituição" e com instrução no lugar do valor vazio. */
  required?: boolean;
}

/** Escolhe a instituição de uma conta ou cria uma nova sem sair do formulário. */
export function InstitutionSelect({ value, onChange, id, required = false }: InstitutionSelectProps) {
  const { data: institutions = [] } = useInstitutions();
  const createInstitution = useCreateInstitution();
  const { toast } = useToast();
  const [creating, setCreating] = useState(false);
  const catalog = availableCatalogBanks(institutions.map((institution) => institution.name));

  const handleChange = async (next: string) => {
    if (next === NEW) {
      setCreating(true);
      return;
    }
    if (next.startsWith(CATALOG_PREFIX)) {
      // Banco do catálogo: vira uma instituição do usuário e já fica selecionado.
      const bank = catalog.find((item) => item.name === next.slice(CATALOG_PREFIX.length));
      if (!bank) return;
      try {
        const created = await createInstitution.mutateAsync({ name: bank.name, sigla: bank.sigla, color: bank.color });
        onChange(created.id);
      } catch (error: unknown) {
        toast({
          title: "Não foi possível adicionar o banco",
          description: error instanceof Error ? error.message : "Tente novamente mais tarde.",
          variant: "destructive",
        });
      }
      return;
    }
    onChange(next === NONE ? null : next);
  };

  return (
    <>
      <Select value={value ?? (required ? undefined : NONE)} onValueChange={handleChange}>
        <SelectTrigger id={id} className="mt-1">
          <SelectValue placeholder={required ? "Selecione a instituição" : "Sem instituição"} />
        </SelectTrigger>
        <SelectContent>
          {!required && <SelectItem value={NONE}>Sem instituição</SelectItem>}
          {institutions.length > 0 && (
            <SelectGroup>
              <SelectLabel>Suas instituições</SelectLabel>
              {institutions.map((institution) => (
                <SelectItem key={institution.id} value={institution.id}>{institution.name}</SelectItem>
              ))}
            </SelectGroup>
          )}
          {catalog.length > 0 && (
            <>
              {institutions.length > 0 && <SelectSeparator />}
              <SelectGroup>
                <SelectLabel>Bancos e fintechs</SelectLabel>
                {catalog.map((bank) => (
                  <SelectItem key={bank.name} value={CATALOG_PREFIX + bank.name}>
                    <span className="flex items-center gap-2">
                      <InstitutionAvatar sigla={bank.sigla} color={bank.color} className="h-5 w-5 text-[9px]" />
                      {bank.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectSeparator />
            </>
          )}
          <SelectItem value={NEW}>+ Nova instituição…</SelectItem>
        </SelectContent>
      </Select>
      <InstitutionDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(institution) => onChange(institution.id)}
      />
    </>
  );
}
