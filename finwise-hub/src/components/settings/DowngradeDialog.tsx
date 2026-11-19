import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** "end-of-period": assinatura no gateway, cancelada ao fim do período pago. "immediate": sem cobrança. */
export type DowngradeMode = "end-of-period" | "immediate";

interface DowngradeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: DowngradeMode;
  /** Está no teste grátis: perde os dias restantes e não pode testar de novo. */
  isTrial: boolean;
  /** Dono de um grupo Família: os membros herdam o plano dele. */
  isFamilyOwner: boolean;
  /** Limites do Gratuito, já em texto ("50 transações por mês, 3 orçamentos..."). */
  limitsText: string | null;
  pending: boolean;
  onConfirm: () => void;
}

/**
 * Confirmação antes de voltar para o Gratuito. "Selecionar Gratuito" derrubava o plano pago na
 * hora e sem aviso; aqui a pessoa vê o que muda, e o que continua valendo, antes de decidir.
 * Cada linha descreve algo que o backend de fato faz.
 */
export function DowngradeDialog({
  open,
  onOpenChange,
  mode,
  isTrial,
  isFamilyOwner,
  limitsText,
  pending,
  onConfirm,
}: DowngradeDialogProps) {
  const description =
    mode === "end-of-period"
      ? "Você mantém o acesso ao plano atual até o fim do período já pago, sem novas cobranças depois disso."
      : "O acesso aos recursos pagos termina agora.";

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Voltar para o Gratuito?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>

        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>Seus dados continuam guardados: nada é apagado.</li>
          <li>
            {limitsText
              ? `Você não poderá criar itens além do limite do Gratuito (${limitsText}). O que já existe continua lá.`
              : "Você não poderá criar itens além do limite do Gratuito. O que já existe continua lá."}
          </li>
          <li>Investimentos e financiamentos ficam ocultos até você assinar de novo.</li>
          <li>Importação de extratos, insights da IA e a tela de Análise (divisão da renda) deixam de estar disponíveis.</li>
          {isFamilyOwner && <li>Os membros do seu grupo perdem o acesso ao plano Família.</li>}
          {isTrial && <li>Você perde os dias que restam do teste e não poderá fazer outro teste grátis.</li>}
        </ul>

        <AlertDialogFooter>
          <AlertDialogCancel>Manter meu plano</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              // Mantém o diálogo aberto até a resposta; quem fecha é o PlanTab, em caso de sucesso.
              event.preventDefault();
              onConfirm();
            }}
            disabled={pending}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {pending ? "Alterando..." : "Voltar para o Gratuito"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
