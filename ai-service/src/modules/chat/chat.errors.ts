/** Erros do chat com os dados, ja com o status HTTP que o handler global devolve. */
export class ChatError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ConversationNotFoundError extends ChatError {
  constructor() {
    super('Conversa não encontrada.', 404, 'CONVERSATION_NOT_FOUND');
  }
}

/** Ja ha uma pergunta em andamento para este usuario. */
export class ChatBusyError extends ChatError {
  constructor() {
    super('Aguarde a resposta anterior antes de enviar outra pergunta.', 409, 'CHAT_BUSY');
  }
}

export class ChatQuotaExceededError extends ChatError {
  constructor(readonly retryAfterSeconds: number) {
    super('Você atingiu o limite diário de perguntas ao assistente. Tente novamente amanhã.', 429, 'CHAT_DAILY_LIMIT');
  }
}

/** O servico de dados recusou o escopo (membro fora do grupo familiar). */
export class ChatScopeForbiddenError extends ChatError {
  constructor(message = 'Você não tem acesso a essa visão dos dados.') {
    super(message, 403, 'CHAT_SCOPE_FORBIDDEN');
  }
}

export class ChatUnavailableError extends ChatError {
  constructor(message = 'O assistente está indisponível no momento. Tente novamente em instantes.') {
    super(message, 503, 'CHAT_UNAVAILABLE');
  }
}

export class ChatTimeoutError extends ChatError {
  constructor() {
    super('A resposta demorou mais que o esperado. Tente uma pergunta mais específica.', 504, 'CHAT_TIMEOUT');
  }
}

/**
 * Erros de um turno em que a IA JA respondeu ao menos uma vez (o custo foi gasto): o controller
 * nao devolve a cota diaria nesses casos. A marca fica no proprio erro (WeakSet), sem mudar o tipo.
 */
const aiConsumedErrors = new WeakSet<object>();

export function markAiConsumed(error: unknown): void {
  if (typeof error === 'object' && error !== null) aiConsumedErrors.add(error);
}

export function wasAiConsumed(error: unknown): boolean {
  return typeof error === 'object' && error !== null && aiConsumedErrors.has(error);
}
