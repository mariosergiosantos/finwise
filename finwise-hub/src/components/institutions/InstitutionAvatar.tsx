import { cn } from "@/lib/utils";

interface InstitutionAvatarProps {
  sigla: string;
  color: string;
  className?: string;
}

export function InstitutionAvatar({ sigla, color, className }: InstitutionAvatarProps) {
  return (
    <div
      className={cn(
        "h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0",
        className,
      )}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {sigla}
    </div>
  );
}
