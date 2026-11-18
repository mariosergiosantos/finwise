import { env } from '../../config/env';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { notifyUser } from '../../lib/notify-user';
import { PluggyClient } from '../../lib/pluggy.client';
import { budgetAlertService } from '../budgets/budget-alert.service';
import { CategoryService } from '../categories/category.service';
import { transactionCategorizer } from '../categorization/transaction-categorizer';
import { OpenFinanceCardsService } from './open-finance.cards.service';
import { OpenFinanceService } from './open-finance.service';
import { OpenFinanceSyncService } from './open-finance.sync.service';
import { OpenFinanceWebhookService } from './open-finance.webhook.service';
import { getPositionsGateway, type PositionsGateway } from './positions-gateway';

function parseConnectorIds(value: string): number[] {
  return value
    .split(',')
    .map((id) => Number(id.trim()))
    .filter((id) => Number.isInteger(id) && id > 0);
}

function build() {
  // env.ts garante estas variaveis quando OPEN_FINANCE_ENABLED=true, e so ai as rotas existem.
  const clientId = env.PLUGGY_CLIENT_ID as string;
  const pluggy = new PluggyClient({ baseUrl: env.PLUGGY_BASE_URL, clientId, clientSecret: env.PLUGGY_CLIENT_SECRET as string });
  // Em modo remote env.ts exige WEALTH_SERVICE_URL com a flag ligada; em local o gateway e sempre o do core.
  const positions = getPositionsGateway() as PositionsGateway;

  return {
    service: new OpenFinanceService({
      pluggy,
      positions,
      gate: billingFeatureGateClient,
      consent: getInternalUserConsent,
      extraConnectorIds: parseConnectorIds(env.OPEN_FINANCE_EXTRA_CONNECTOR_IDS),
    }),
    sync: new OpenFinanceSyncService({
      pluggy,
      positions,
      gate: billingFeatureGateClient,
      consent: getInternalUserConsent,
      categories: new CategoryService(),
      categorizer: transactionCategorizer,
      budgetAlerts: budgetAlertService,
      notify: notifyUser,
    }),
    webhook: new OpenFinanceWebhookService({
      clientId,
      secrets: [env.PLUGGY_WEBHOOK_SECRET, env.PLUGGY_WEBHOOK_SECRET_PREVIOUS].filter(
        (secret): secret is string => Boolean(secret),
      ),
    }),
    cards: new OpenFinanceCardsService(),
  };
}

let instance: ReturnType<typeof build> | null = null;

export function getOpenFinance() {
  instance ??= build();
  return instance;
}
