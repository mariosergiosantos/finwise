import { budgetExceededTemplate } from './budget-exceeded.template';
import { goalReachedTemplate } from './goal-reached.template';
import { planChangedTemplate } from './plan-changed.template';
import { trialStartedTemplate } from './trial-started.template';
import type { EmailTemplate } from './types';
import { welcomeTemplate } from './welcome.template';

export const EMAIL_TEMPLATE_REGISTRY: Record<string, EmailTemplate<any>> = {
  welcome: welcomeTemplate,
  'plan-changed': planChangedTemplate,
  'trial-started': trialStartedTemplate,
  'budget-exceeded': budgetExceededTemplate,
  'goal-reached': goalReachedTemplate,
};

export function resolveEmailTemplate(templateKey: string): EmailTemplate<any> | undefined {
  return EMAIL_TEMPLATE_REGISTRY[templateKey];
}
