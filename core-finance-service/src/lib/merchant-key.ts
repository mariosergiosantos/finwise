/**
 * Normalizacao de descricoes de extrato.
 *
 * - `sanitizeForAi`: mascara dados pessoais ANTES de a descricao sair para um provedor de IA.
 * - `merchantKey`: chave estavel do estabelecimento (sem parcela, data, codigos, acento),
 *   usada como chave do cache. "PAG*PADARIA 01/12 #4821" e "padaria" caem na mesma chave.
 *
 * Espelhado em `ai-service/src/lib/merchant-key.ts`: mantenha os dois iguais,
 * ou o aprendizado (regras do usuario) e o cache deixam de casar entre os servicos.
 * (merchant-key.test.ts tambem e identico nos dois.)
 */

const MIN_KEY_LENGTH = 3;
const MAX_KEY_LENGTH = 120;

export function sanitizeForAi(text: string): string {
  return text
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF]')
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '[CNPJ]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]')
    .replace(/(?:\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, '[TEL]')
    .replace(/\b\d{10,}\b/g, '[NUM_CONTA]')
    .trim();
}

export function merchantKey(description: string): string {
  const key = description
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, ' ')
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, ' ')
    .replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g, ' ')
    // Prefixo de adquirente/intermediador: "pag*loja", "mp*loja", "sumup*loja".
    .replace(/^[a-z0-9 ]{2,12}\*/, ' ')
    // Parcelas: "parc 01/12", "parcela 3 de 10", "01/12".
    .replace(/\bparc(?:ela)?\.?\s*\d{1,2}\s*(?:\/|de)\s*\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_KEY_LENGTH)
    .trim();

  return key.length >= MIN_KEY_LENGTH ? key : '';
}
