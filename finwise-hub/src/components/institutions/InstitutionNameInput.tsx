import { useId } from "react";
import { Input } from "@/components/ui/input";
import { useInstitutions } from "@/hooks/useInstitutions";

interface InstitutionNameInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

/**
 * Investimentos e financiamentos guardam a instituição como texto. O campo sugere as
 * instituições já cadastradas, mas segue aceitando qualquer nome digitado.
 */
export function InstitutionNameInput({ value, onChange, placeholder = "Ex: Banco do Brasil" }: InstitutionNameInputProps) {
  const listId = useId();
  const { data: institutions = [] } = useInstitutions();

  return (
    <>
      <Input
        list={listId}
        placeholder={placeholder}
        className="mt-1"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={listId}>
        {institutions.map((institution) => (
          <option key={institution.id} value={institution.name} />
        ))}
      </datalist>
    </>
  );
}
