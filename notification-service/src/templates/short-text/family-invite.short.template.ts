import type { FamilyInviteTemplateData } from '../family-invite.template';

export function familyInviteShortTemplate(data: FamilyInviteTemplateData): { body: string } {
  return {
    body: `${data.ownerName} convidou voce para o grupo familiar no FinWise. Acesse Configuracoes > Familia para responder.`,
  };
}
