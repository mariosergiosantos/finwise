import { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useInstitutions } from "@/hooks/useInstitutions";
import { InstitutionDialog } from "./InstitutionDialog";

const NONE = "__none__";
const NEW = "__new__";
const LEGACY = "__legacy__";

export interface InstitutionChoice {
  id: string | null;
  name: string;
}

interface InstitutionNameSelectProps {
  /** Cópia do nome guardada no registro (investimentos e financiamentos). */
  name: string;
  /** Instituição cadastrada vinculada ao registro, quando já existe o vínculo. */
  institutionId: string | null;
  onChange: (choice: InstitutionChoice) => void;
  id?: string;
}

/**
 * Escolhe a instituição entre as cadastradas (as mesmas das contas).
 * Não aceita texto livre: uma instituição nova nasce pelo diálogo de cadastro.
 *
 * Registros antigos só têm o nome: quando ele bate com uma instituição cadastrada o vínculo é feito
 * sozinho; quando não bate, o nome segue selecionável como "não cadastrada" para não ser perdido.
 */
export function InstitutionNameSelect({ name, institutionId, onChange, id }: InstitutionNameSelectProps) {
  const { data: institutions = [] } = useInstitutions();
  const [creating, setCreating] = useState(false);

  const linked = institutionId ? institutions.find((institution) => institution.id === institutionId) : undefined;
  const matchedByName = !institutionId && name ? institutions.find((institution) => institution.name === name) : undefined;
  const current = linked ?? matchedByName;

  // Vínculo automático dos registros antigos (só tinham o nome).
  useEffect(() => {
    if (matchedByName) onChange({ id: matchedByName.id, name: matchedByName.name });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchedByName?.id]);

  const handleChange = (next: string) => {
    if (next === NEW) {
      setCreating(true);
      return;
    }
    if (next === LEGACY) return;
    if (next === NONE) {
      onChange({ id: null, name: "" });
      return;
    }
    const chosen = institutions.find((institution) => institution.id === next);
    if (chosen) onChange({ id: chosen.id, name: chosen.name });
  };

  const selected = current?.id ?? (name ? LEGACY : NONE);

  return (
    <>
      <Select value={selected} onValueChange={handleChange}>
        <SelectTrigger id={id} className="mt-1"><SelectValue placeholder="Selecione a instituição" /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Sem instituição</SelectItem>
          {selected === LEGACY && <SelectItem value={LEGACY}>{name} · não cadastrada</SelectItem>}
          {institutions.map((institution) => (
            <SelectItem key={institution.id} value={institution.id}>
              {institution.name}
            </SelectItem>
          ))}
          <SelectItem value={NEW}>+ Nova instituição…</SelectItem>
        </SelectContent>
      </Select>
      <InstitutionDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(institution) => onChange({ id: institution.id, name: institution.name })}
      />
    </>
  );
}
