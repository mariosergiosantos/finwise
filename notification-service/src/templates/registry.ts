import { budgetExceededTemplate } from './budget-exceeded.template';
import { emailVerificationCodeTemplate } from './email-verification-code.template';
import { familyInviteTemplate } from './family-invite.template';
import { goalReachedTemplate } from './goal-reached.template';
import { openFinanceReconnectTemplate } from './open-finance-reconnect.template';
import { passwordChangedTemplate } from './password-changed.template';
import { passwordResetCodeTemplate } from './password-reset-code.template';
import { paymentConfirmedTemplate } from './payment-confirmed.template';
import { paymentFailedTemplate } from './payment-failed.template';
import { planChangedTemplate } from './plan-changed.template';
import { trialEndedTemplate } from './trial-ended.template';
import { trialEndingTemplate } from './trial-ending.template';
import { trialStartedTemplate } from './trial-started.template';
import type { EmailTemplate } from './types';
import { welcomeTemplate } from './welcome.template';

export const EMAIL_TEMPLATE_REGISTRY: Record<string, EmailTemplate<any>> = {
  welcome: welcomeTemplate,
  'plan-changed': planChangedTemplate,
  'trial-started': trialStartedTemplate,
  'trial-ending': trialEndingTemplate,
  'trial-ended': trialEndedTemplate,
  'budget-exceeded': budgetExceededTemplate,
  'goal-reached': goalReachedTemplate,
  'payment-confirmed': paymentConfirmedTemplate,
  'payment-failed': paymentFailedTemplate,
  'family-invite': familyInviteTemplate,
  'open-finance-reconnect': openFinanceReconnectTemplate,
  'password-reset-code': passwordResetCodeTemplate,
  'password-changed': passwordChangedTemplate,
  'email-verification-code': emailVerificationCodeTemplate,
};

export function resolveEmailTemplate(templateKey: string): EmailTemplate<any> | undefined {
  return EMAIL_TEMPLATE_REGISTRY[templateKey];
}
