import type { FamilyInviteTemplateData } from '../family-invite.template';

export function familyInviteShortTemplate(data: FamilyInviteTemplateData): { body: string } {
  return {
    body: `${data.ownerName} convidou você para o grupo familiar no FinWise. Acesse Configurações > Família para responder.`,
  };
}
