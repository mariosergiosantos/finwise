import { formatDate } from './email/format';
import { paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

export type PlanChangedTemplateData = {
  previousPlanName: string;
  newPlanName: string;
  effectiveDate: string;
  direction: 'upgrade' | 'downgrade';
};

export const planChangedTemplate: EmailTemplate<PlanChangedTemplateData> = (data) => {
  const subject = `Seu plano FinWise foi atualizado para ${data.newPlanName}`;

  const directionMessage =
    data.direction === 'upgrade'
      ? 'Aproveite os novos recursos disponíveis no seu plano!'
      : 'Alguns recursos do plano anterior podem ter sido desabilitados.';

  const { html, text } = renderEmail({
    preheader: `Seu plano mudou de ${data.previousPlanName} para ${data.newPlanName}.`,
    title: 'Seu plano foi atualizado',
    blocks: [
      paragraph(
        'Seu plano mudou de ',
        { strong: data.previousPlanName },
        ' para ',
        { strong: data.newPlanName },
        ` em ${formatDate(data.effectiveDate)}.`,
      ),
      paragraph(directionMessage),
    ],
    highlight: { label: 'Novo plano', value: data.newPlanName },
    cta: { label: 'Ver meu plano', path: '/settings?tab=plan', fallback: ['Veja os detalhes em Configurações > Plano no FinWise.'] },
  });

  return { subject, html, text };
};
