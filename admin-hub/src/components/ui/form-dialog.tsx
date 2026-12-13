import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const SIZE_CLASSES = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
} as const;

export interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  size?: keyof typeof SIZE_CLASSES;
  onSubmit: () => unknown;
  submitLabel: string;
  submittingLabel?: string;
  cancelLabel?: string;
  submitting?: boolean;
  submitDisabled?: boolean;
  /** Ação destrutiva exibida à esquerda do rodapé (ex.: excluir). */
  destructiveAction?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Popup centralizado padrão para formulários: cabeçalho fixo, corpo com
 * scroll próprio e rodapé fixo com Cancelar + Confirmar. O corpo fica dentro
 * de um <form>, então Enter envia e Esc fecha.
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  size = "md",
  onSubmit,
  submitLabel,
  submittingLabel = "Salvando...",
  cancelLabel = "Cancelar",
  submitting = false,
  submitDisabled = false,
  destructiveAction,
  children,
}: FormDialogProps) {
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // O submit sobe pela árvore React através de portais: sem isto, um FormDialog
    // aberto dentro de outro (ex.: instituição dentro de conta) enviaria os dois.
    event.stopPropagation();
    void onSubmit();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 p-0", SIZE_CLASSES[size])}>
        <form onSubmit={handleSubmit} className="flex min-h-0 min-w-0 flex-1 flex-col">
          <DialogHeader className="px-6 pb-4 pr-12 pt-6">
            <DialogTitle className="font-heading">{title}</DialogTitle>
            {description ? (
              <DialogDescription>{description}</DialogDescription>
            ) : (
              <DialogDescription className="sr-only">{title}</DialogDescription>
            )}
          </DialogHeader>
          <div className="flex-1 space-y-4 overflow-y-auto px-6 pb-4">{children}</div>
          <DialogFooter className="items-center gap-2 border-t px-6 py-4 sm:space-x-0">
            {destructiveAction && <div className="sm:mr-auto">{destructiveAction}</div>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              {cancelLabel}
            </Button>
            <Button type="submit" disabled={submitting || submitDisabled}>
              {submitting ? submittingLabel : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
