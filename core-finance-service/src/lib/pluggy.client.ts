import { getLogContext } from './logger-instance';

const API_KEY_TTL_MS = 110 * 60 * 1000; // a Pluggy emite por 2 horas; renova antes
const PAGE_SIZE = 500;
const IDS_BATCH_SIZE = 500;
const REQUEST_TIMEOUT_MS = 20_000;
const DEFAULT_RATE_LIMIT_WAIT_SECONDS = 60;

export type PluggyConnector = { id: number; name: string; primaryColor?: string | null };

export type PluggyItem = {
  id: string;
  status: string;
  executionStatus: string;
  clientUserId?: string | null;
  connector: PluggyConnector;
  consentExpiresAt?: string | null;
  error?: { code: string; message: string } | null;
};

export type PluggyAccount = {
  id: string;
  type: 'BANK' | 'CREDIT' | string;
  subtype?: string | null;
  name: string;
  marketingName?: string | null;
  number?: string | null;
  // Nome do titular da conta (dado pessoal: nunca logar).
  owner?: string | null;
  balance: number;
  currencyCode?: string | null;
  // Conta corrente/poupanca: "341/0001/12345678-9" (banco/agencia/conta). So o 1o segmento e lido.
  bankData?: { transferNumber?: string | null } | null;
  creditData?: {
    creditLimit?: number | null;
    availableCreditLimit?: number | null;
    balanceCloseDate?: string | null;
    balanceDueDate?: string | null;
  } | null;
};

export type PluggyTransaction = {
  id: string;
  accountId: string;
  description: string;
  /** Na moeda da compra (`currencyCode`), nao necessariamente em reais. */
  amount: number;
  currencyCode?: string | null;
  /** Valor na moeda da conta; o banco so manda quando a compra foi em outra moeda. */
  amountInAccountCurrency?: number | null;
  date: string;
  type: 'DEBIT' | 'CREDIT';
  status?: 'POSTED' | 'PENDING' | null;
  category?: string | null;
  categoryId?: string | null;
  providerId?: string | null;
  operationType?: string | null;
  operationTypeAdditionalInfo?: string | null;
  order?: number | null;
  creditCardMetadata?: {
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    billId?: string | null;
    billForecastDate?: string | null;
    purchaseDate?: string | null;
  } | null;
};

export type PluggyBill = {
  id: string;
  dueDate: string;
  totalAmount: number;
  minimumPaymentAmount?: number | null;
  financeCharges?: Array<{ type: string; amount: number }> | null;
};

export type PluggyInvestment = {
  id: string;
  name: string;
  type: string;
  subtype?: string | null;
  status?: string | null;
  balance: number;
  amount?: number | null;
  amountOriginal?: number | null;
  quantity?: number | null;
  value?: number | null;
  issuer?: string | null;
  dueDate?: string | null;
  issueDate?: string | null;
  date?: string | null;
  rate?: number | null;
  rateType?: string | null;
  fixedAnnualRate?: number | null;
};

export type PluggyLoan = {
  id: string;
  productName: string;
  kind?: string | null;
  type?: string | null;
  contractAmount?: number | null;
  contractDate?: string | null;
  dueDate?: string | null;
  CET?: number | null;
  installments?: {
    totalNumberOfInstallments?: number | null;
    paidInstallments?: number | null;
    dueInstallments?: number | null;
  } | null;
  payments?: {
    contractOutstandingBalance?: number | null;
    releases?: Array<{ paidAmount?: number | null; paidDate?: string | null }> | null;
  } | null;
};

export type TransactionFilters = { createdAtFrom?: string; dateFrom?: string };

export class PluggyApiError extends Error {
  constructor(
    public readonly status: number,
    path: string,
  ) {
    // So metodo/rota e status: o corpo pode trazer dado financeiro e vai para o log.
    super(`Pluggy ${path} respondeu ${status}`);
    this.name = 'PluggyApiError';
  }
}

type PluggyClientConfig = {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

type RequestOptions = { method?: string; body?: unknown; allow404?: boolean };

/**
 * Cliente fino da API Pluggy. Usa fetch nativo, como os demais clientes do servico, em
 * vez de `pluggy-sdk`: o SDK exige Node ^22.23.4 e traz dependencias (got, jsonwebtoken)
 * sem ganho aqui, e a base URL configuravel e o que permite simular a Pluggy no WireMock.
 */
export class PluggyClient {
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private apiKey: string | null = null;
  private apiKeyExpiresAt = 0;

  constructor(private readonly config: PluggyClientConfig) {
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.sleep = config.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = config.now ?? Date.now;
  }

  async createConnectToken(input: { clientUserId: string; itemId?: string }): Promise<string> {
    const body = {
      ...(input.itemId ? { itemId: input.itemId } : {}),
      // Sempre em `options`: fora dele a API descarta o campo e ainda responde 200.
      options: { clientUserId: input.clientUserId },
    };
    const response = await this.request<{ accessToken: string }>('/connect_token', { method: 'POST', body });
    return response.accessToken;
  }

  getItem(itemId: string): Promise<PluggyItem> {
    return this.request<PluggyItem>(`/items/${itemId}`);
  }

  async deleteItem(itemId: string): Promise<void> {
    await this.request(`/items/${itemId}`, { method: 'DELETE', allow404: true });
  }

  /** Pede nova coleta no banco. Assincrono: a Pluggy conclui depois e avisa por `item/updated`. */
  updateItem(itemId: string): Promise<PluggyItem> {
    return this.request<PluggyItem>(`/items/${itemId}`, { method: 'PATCH', body: {} });
  }

  async disableAutoSync(itemId: string): Promise<void> {
    await this.request(`/items/${itemId}/disable-auto-sync`, { method: 'PATCH' });
  }

  async listOpenFinanceConnectorIds(): Promise<number[]> {
    const { results } = await this.request<{ results: PluggyConnector[] }>('/connectors?isOpenFinance=true');
    return results.map((connector) => connector.id);
  }

  listAccounts(itemId: string): Promise<PluggyAccount[]> {
    return this.listPaged<PluggyAccount>('/accounts', { itemId });
  }

  listBills(accountId: string): Promise<PluggyBill[]> {
    return this.listPaged<PluggyBill>('/bills', { accountId });
  }

  listInvestments(itemId: string): Promise<PluggyInvestment[]> {
    return this.listPaged<PluggyInvestment>('/investments', { itemId });
  }

  async listLoans(itemId: string): Promise<PluggyLoan[]> {
    const { results } = await this.request<{ results: PluggyLoan[] }>(
      `/loans?${new URLSearchParams({ itemId }).toString()}`,
    );
    return results;
  }

  listTransactions(accountId: string, filters: TransactionFilters = {}): Promise<PluggyTransaction[]> {
    const params = new URLSearchParams({ accountId });
    if (filters.createdAtFrom) params.set('createdAtFrom', filters.createdAtFrom);
    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
    return this.listByCursor(`?${params.toString()}`);
  }

  async listTransactionsByIds(accountId: string, ids: string[]): Promise<PluggyTransaction[]> {
    const transactions: PluggyTransaction[] = [];

    for (let start = 0; start < ids.length; start += IDS_BATCH_SIZE) {
      const batch = ids.slice(start, start + IDS_BATCH_SIZE);
      const params = new URLSearchParams({ accountId, ids: batch.join(',') });
      transactions.push(...(await this.listByCursor(`?${params.toString()}`)));
    }

    return transactions;
  }

  private async listByCursor(firstQuery: string): Promise<PluggyTransaction[]> {
    const transactions: PluggyTransaction[] = [];
    let query: string | null = firstQuery;

    while (query !== null) {
      const page: { results: PluggyTransaction[]; next: string | null } = await this.request(
        `/v2/transactions${query}`,
      );
      transactions.push(...page.results);
      query = page.next;
    }

    return transactions;
  }

  private async listPaged<T>(path: string, filters: Record<string, string>): Promise<T[]> {
    const items: T[] = [];
    let page = 1;
    let totalPages = 1;

    do {
      const params = new URLSearchParams({ ...filters, pageSize: String(PAGE_SIZE), page: String(page) });
      const response = await this.request<{ results: T[]; totalPages?: number }>(`${path}?${params.toString()}`);
      items.push(...response.results);
      totalPages = response.totalPages ?? 1;
      page += 1;
    } while (page <= totalPages);

    return items;
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    let response = await this.send(path, options, await this.getApiKey());

    if (response.status === 403) {
      this.apiKey = null;
      response = await this.send(path, options, await this.getApiKey());
    }

    if (response.status === 429) {
      const seconds = Number(response.headers.get('RateLimit-Reset')) || DEFAULT_RATE_LIMIT_WAIT_SECONDS;
      await this.sleep(seconds * 1000);
      response = await this.send(path, options, await this.getApiKey());
    }

    if (response.status === 404 && options.allow404) {
      return undefined as T;
    }

    if (!response.ok) {
      throw new PluggyApiError(response.status, `${options.method ?? 'GET'} ${routeOf(path)}`);
    }

    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  private send(path: string, options: RequestOptions, apiKey: string): Promise<Response> {
    return this.fetchImpl(`${this.config.baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey,
        'x-correlation-id': getLogContext().correlationId,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }

  private async getApiKey(): Promise<string> {
    if (this.apiKey && this.now() < this.apiKeyExpiresAt) {
      return this.apiKey;
    }

    const response = await this.fetchImpl(`${this.config.baseUrl}/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: this.config.clientId, clientSecret: this.config.clientSecret }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new PluggyApiError(response.status, 'POST /auth');
    }

    const { apiKey } = (await response.json()) as { apiKey: string };
    this.apiKey = apiKey;
    this.apiKeyExpiresAt = this.now() + API_KEY_TTL_MS;
    return apiKey;
  }
}

function routeOf(path: string): string {
  return path.split('?')[0];
}
