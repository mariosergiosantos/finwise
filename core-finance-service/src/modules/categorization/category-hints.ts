/**
 * Palpites deterministicos de categoria a partir da descricao do extrato. Servem ao backfill
 * (`scripts/backfill-categories.ts`): sao baratos, previsiveis e nao dependem de IA. A categorizacao do
 * dia a dia continua sendo regras do usuario -> IA; aqui so entra o que e inequivoco.
 *
 * Os nomes sao os das categorias padrao do sistema (migration `revisao_categorias_padrao`).
 */

export type HintType = 'income' | 'expense';

export interface CategoryHint {
  parent: string;
  sub: string;
  /** Subcategorias em que a transacao ja pode estar e ainda assim ser corrigida (ex.: ChatGPT em "Encargos/Impostos"). */
  from?: string[];
}

export interface HintInput {
  description: string;
  type: HintType;
}

export interface HintOptions {
  /** Nomes do titular: PIX com esses nomes e transferencia entre contas proprias, nao "pessoa". */
  ownerNames?: string[];
}

/** Maiusculas, sem acento, so letras/numeros separados por um espaco. */
export function normalizeForHints(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

const PIX_TARGET = 'PIX e Transferências';
const SENT: CategoryHint = { parent: PIX_TARGET, sub: 'Enviado a pessoas' };
const RECEIVED_FROM = ['Vendas/Reembolso'];
const RECEIVED: CategoryHint = { parent: PIX_TARGET, sub: 'Recebido de pessoas' };

const PIX_SENT = /^(PIX|TED|DOC|TRANSF(ERENCIA)?( PIX)?) ENVIAD[OA]\b/;
const PIX_RECEIVED = /^(PIX|TED|DOC|TRANSF(ERENCIA)?( PIX)?) RECEBID[OA]\b/;
/** Quem recebe e empresa ou estabelecimento, nao pessoa. */
const BUSINESS_MARKER = /\b(LTDA|EIRELI|MEI|EPP|S A|BANCO|PAGAMENTOS|INSTITUICAO|FINANCEIRA|COMERCIO|SERVICOS|MERCADO|SUPERMERCADO|PADARIA|FARMACIA|DROGARIA|POSTO|RESTAURANTE|LANCHONETE)\b/;

type KeywordRule = { type: HintType; pattern: RegExp; target: CategoryHint };

// Ordem importa: a primeira que casa vence (UBER EATS antes de UBER).
const KEYWORD_RULES: KeywordRule[] = [
  { type: 'expense', pattern: /UBER ?EATS|IFOOD/, target: { parent: 'Alimentação', sub: 'Delivery/Lanches' } },
  { type: 'expense', pattern: /\bUBER|\b99 ?(POP|TAXI)|\b99APP/, target: { parent: 'Transporte', sub: 'Uber/99' } },
  { type: 'expense', pattern: /TAGITAU|SEM PARAR|CONECTCAR|VELOE|ESTACIONAMENTO/, target: { parent: 'Transporte', sub: 'Pedágio/Estacionamento' } },
  { type: 'expense', pattern: /ABASTEC|\bPOSTO\b|SHELL|IPIRANGA/, target: { parent: 'Transporte', sub: 'Combustível' } },
  { type: 'expense', pattern: /DROGARIA|DROGASIL|RAIA|PACHECO|PAGUE MENOS|FARMACIA/, target: { parent: 'Saúde', sub: 'Farmácia' } },
  { type: 'expense', pattern: /\bALURA\b|CURSOFLUEN|ASIMOV ACADEMY|UDEMY|COURSERA|ROCKETSEAT/, target: { parent: 'Educação', sub: 'Cursos/Workshop' } },
  { type: 'expense', pattern: /SPOTIFY|NETFLIX|DISNEY ?PLUS|HBO ?MAX|PRIME ?VIDEO|YOUTUBE ?PREMIUM/, target: { parent: 'Lazer/Entretenimento', sub: 'Streaming (Netflix/Spotify)' } },
  { type: 'expense', pattern: /OPENAI|CHATGPT|ANTHROPIC|GITHUB|ICLOUD|ADOBE|NOTION|DROPBOX/, target: { parent: 'Assinaturas', sub: 'Software/IA/Nuvem', from: ['Encargos/Impostos'] } },
  { type: 'expense', pattern: /\bIOF\b/, target: { parent: 'Outros', sub: 'Encargos/Impostos' } },
  { type: 'expense', pattern: /AMAZON|MERCADOLIVRE|MERCADO LIVRE|SHOPEE|KABUM|CASASBAHIA|MAGALU|MAGAZINELUIZA|ALIEXPRESS|SHEIN/, target: { parent: 'Compras', sub: 'Marketplace/Lojas online' } },
  { type: 'expense', pattern: /SAMSUNG/, target: { parent: 'Compras', sub: 'Eletrônicos/Hardware' } },
  { type: 'expense', pattern: /RENNER|RIACHUELO|\bZARA\b|PANDORA/, target: { parent: 'Compras', sub: 'Roupas/Acessórios' } },
  { type: 'expense', pattern: /COBASI|PETZ|PETLOVE/, target: { parent: 'Compras', sub: 'Pets (Ração/Vet)' } },
];

function isOwner(description: string, ownerNames: string[]): boolean {
  return ownerNames.some((name) => {
    const tokens = normalizeForHints(name).split(' ').filter(Boolean);
    if (tokens.length === 0) return false;
    // Dois primeiros nomes bastam: o extrato trunca o nome ("MARIO SERGIO ALM").
    const needle = tokens.slice(0, 2).join(' ');
    return ` ${description} `.includes(` ${needle} `) || description.endsWith(` ${needle}`);
  });
}

export function suggestCategory(input: HintInput, options: HintOptions = {}): CategoryHint | null {
  const description = normalizeForHints(input.description);
  if (!description) return null;

  if (input.type === 'expense' && PIX_SENT.test(description)) {
    if (BUSINESS_MARKER.test(description) || isOwner(description, options.ownerNames ?? [])) return null;
    return { ...SENT };
  }
  if (input.type === 'income' && PIX_RECEIVED.test(description)) {
    if (BUSINESS_MARKER.test(description) || isOwner(description, options.ownerNames ?? [])) return null;
    return { ...RECEIVED, from: [...RECEIVED_FROM] };
  }
  if (PIX_SENT.test(description) || PIX_RECEIVED.test(description)) return null;

  const rule = KEYWORD_RULES.find((candidate) => candidate.type === input.type && candidate.pattern.test(description));
  return rule ? { ...rule.target, ...(rule.target.from ? { from: [...rule.target.from] } : {}) } : null;
}
