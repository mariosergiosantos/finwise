import { budgetExceededShortTemplate } from './budget-exceeded.short.template';
import { familyInviteShortTemplate } from './family-invite.short.template';
import { goalReachedShortTemplate } from './goal-reached.short.template';
import { paymentConfirmedShortTemplate } from './payment-confirmed.short.template';
import { paymentFailedShortTemplate } from './payment-failed.short.template';
import { planChangedShortTemplate } from './plan-changed.short.template';
import { trialEndedShortTemplate } from './trial-ended.short.template';
import { trialEndingShortTemplate } from './trial-ending.short.template';
import { trialStartedShortTemplate } from './trial-started.short.template';
import { welcomeShortTemplate } from './welcome.short.template';

export type ShortTextTemplate = (data: any) => { body: string };

export const SHORT_TEXT_TEMPLATE_REGISTRY: Record<string, ShortTextTemplate> = {
  welcome: welcomeShortTemplate,
  'plan-changed': planChangedShortTemplate,
  'trial-started': trialStartedShortTemplate,
  'trial-ending': trialEndingShortTemplate,
  'trial-ended': trialEndedShortTemplate,
  'budget-exceeded': budgetExceededShortTemplate,
  'goal-reached': goalReachedShortTemplate,
  'payment-confirmed': paymentConfirmedShortTemplate,
  'payment-failed': paymentFailedShortTemplate,
  'family-invite': familyInviteShortTemplate,
};

export function resolveShortTextTemplate(key: string, data: unknown): { body: string } | null {
  const template = SHORT_TEXT_TEMPLATE_REGISTRY[key];

  if (!template) {
    return null;
  }

  return template(data as any);
}
