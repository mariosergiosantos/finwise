import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useInstitutions } from "@/hooks/useInstitutions";
import { InstitutionDialog } from "./InstitutionDialog";

const NONE = "__none__";
const NEW = "__new__";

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
  const [creating, setCreating] = useState(false);

  const handleChange = (next: string) => {
    if (next === NEW) {
      setCreating(true);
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
          {institutions.map((institution) => (
            <SelectItem key={institution.id} value={institution.id}>{institution.name}</SelectItem>
          ))}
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
