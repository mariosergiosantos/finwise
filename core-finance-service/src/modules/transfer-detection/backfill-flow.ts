import type { DetectionReport } from './transfer-detection.service';

export interface UndoFile {
  changedTransactionIds: string[];
  /** Rótulos de motivo gravados em linhas que já estavam fora dos totais; o --undo NÃO os reverte. */
  legacyLabeledTransactionIds: string[];
}

function stringArray(value: unknown, field: string, required: boolean): string[] {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
    throw new Error(`Arquivo de desfazer inválido: ${field} deve ser uma lista de textos`);
  }
  return value;
}

/** Valida o arquivo gerado por --apply; erro (pt-BR) se o formato ou o usuário não batem. */
export function parseUndoFile(raw: string, userId: string): UndoFile {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('Arquivo de desfazer inválido: JSON malformado');
  }
  if (typeof data !== 'object' || data === null) throw new Error('Arquivo de desfazer inválido: esperado um objeto JSON');
  const obj = data as Record<string, unknown>;
  if (typeof obj.userId !== 'string') throw new Error('Arquivo de desfazer inválido: userId ausente');
  if (obj.userId !== userId) throw new Error('O arquivo de desfazer pertence a outro usuário (--user não confere)');
  return {
    changedTransactionIds: stringArray(obj.changedTransactionIds, 'changedTransactionIds', true),
    legacyLabeledTransactionIds: stringArray(obj.legacyLabeledTransactionIds, 'legacyLabeledTransactionIds', false),
  };
}

export interface ApplyDeps {
  detect: (userId: string) => Promise<DetectionReport>;
  classify: (userId: string) => Promise<string[]>;
  writeFile: (file: string, data: string) => void;
  /** Reserva quando o arquivo de desfazer nao pode ser gravado (disco somente leitura, sem permissao). */
  printFallback: (text: string) => void;
  now: () => Date;
}

export interface ApplyResult {
  report: DetectionReport;
  file: string;
  legacyLabeledTransactionIds: string[];
  classifyError: Error | null;
}

/** Detecta, grava o arquivo de desfazer ANTES de classificar, e o reescreve com os rótulos. */
export async function runApply(userId: string, deps: ApplyDeps): Promise<ApplyResult> {
  const report = await deps.detect(userId);
  const generatedAt = deps.now().toISOString();
  const file = `backfill-transfers-${generatedAt.replace(/[:.]/g, '-')}.json`;
  const content = (legacy: string[]) =>
    JSON.stringify(
      { userId, generatedAt, changedTransactionIds: report.changedTransactionIds, legacyLabeledTransactionIds: legacy },
      null,
      2,
    );
  const save = (legacy: string[]) => deps.writeFile(file, content(legacy));
  try {
    save([]);
  } catch (error) {
    // A deteccao ja foi gravada: sem o arquivo, os ids alterados so existem aqui. Imprime para nao perde-los.
    deps.printFallback(
      `Não foi possível gravar o arquivo de desfazer (${file}). Guarde este conteúdo e salve-o num arquivo para usar com --undo:\n${content([])}`,
    );
    throw new Error(`Falha ao gravar o arquivo de desfazer: ${(error as Error).message}`);
  }
  try {
    const legacy = await deps.classify(userId);
    save(legacy);
    return { report, file, legacyLabeledTransactionIds: legacy, classifyError: null };
  } catch (error) {
    return { report, file, legacyLabeledTransactionIds: [], classifyError: error as Error };
  }
}
