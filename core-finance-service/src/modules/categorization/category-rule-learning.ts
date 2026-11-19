import { z } from 'zod';
import { ruleKey } from './categorization-rule.service';

/**
 * Aprendizado a partir de um backfill: para cada estabelecimento que o backfill reclassificou, vira
 * regra do usuario ("este estabelecimento vai nesta categoria"), e os proximos lancamentos ja nascem
 * certos, sem IA. So cria a regra quando TODAS as linhas do usuario daquele estabelecimento (mesmo tipo)
 * concordam: se ele escolheu outra categoria numa delas, nao ha o que aprender.
 */

export interface LearnRow {
  id: string;
  merchantKey: string | null;
  type: 'income' | 'expense';
  description: string;
  categoryId: string | null;
  subCategoryId: string | null;
}

export interface PlannedRule {
  merchantKey: string;
  type: 'income' | 'expense';
  categoryId: string;
  subCategoryId: string | null;
  /** Quantas linhas do usuario ja seguem esta regra. */
  rows: number;
  sample: string;
}

export interface RuleLearningPlan {
  rules: PlannedRule[];
  skipped: { sem_chave: number; sem_categoria: number; ja_tem_regra: number; conflito: number; chave_fraca: number };
}

/**
 * `seedIds` sao as linhas que o backfill tocou; `rows` traz todas as linhas do usuario com as chaves
 * dessas (a contraprova); `existing` sao as regras que ele ja tem (`tipo|chave`), que nunca sao trocadas.
 */
export function planRuleLearning(seedIds: Set<string>, rows: LearnRow[], existing: Set<string>): RuleLearningPlan {
  const plan: RuleLearningPlan = { rules: [], skipped: { sem_chave: 0, sem_categoria: 0, ja_tem_regra: 0, conflito: 0, chave_fraca: 0 } };

  const groups = new Map<string, LearnRow[]>();
  for (const row of rows) {
    if (!row.merchantKey) continue;
    const key = ruleKey(row.type, row.merchantKey);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  const seen = new Set<string>();
  for (const seed of rows.filter((row) => seedIds.has(row.id))) {
    if (!seed.merchantKey) {
      plan.skipped.sem_chave++;
      continue;
    }
    const key = ruleKey(seed.type, seed.merchantKey);
    if (seen.has(key)) continue;
    seen.add(key);

    // O merchantKey apaga o prefixo antes do "*" ("UBER * PENDING" vira "pending"): sobrando uma palavra so,
    // a chave nao diz mais quem e o estabelecimento e pegaria qualquer "algo*PENDING".
    if (seed.description.includes('*') && !seed.merchantKey.includes(' ')) {
      plan.skipped.chave_fraca++;
      continue;
    }

    if (existing.has(key)) {
      plan.skipped.ja_tem_regra++;
      continue;
    }

    const group = groups.get(key) ?? [seed];
    if (group.some((row) => !row.categoryId)) {
      plan.skipped.sem_categoria++;
      continue;
    }
    if (group.some((row) => row.categoryId !== seed.categoryId || row.subCategoryId !== seed.subCategoryId)) {
      plan.skipped.conflito++;
      continue;
    }

    plan.rules.push({
      merchantKey: seed.merchantKey,
      type: seed.type,
      categoryId: seed.categoryId as string,
      subCategoryId: seed.subCategoryId,
      rows: group.length,
      sample: seed.description,
    });
  }

  plan.rules.sort((a, b) => b.rows - a.rows);
  return plan;
}

const REPORT_TOP = 12;

export function formatRuleLearningReport(plan: RuleLearningPlan, options: { apply: boolean }): string {
  const covered = plan.rules.reduce((sum, rule) => sum + rule.rows, 0);
  const lines = [
    options.apply ? 'APLICADO' : 'DRY-RUN (nada foi gravado; use --apply)',
    `Regras a criar: ${plan.rules.length} (cobrem ${covered} linhas já existentes)`,
  ];
  for (const rule of plan.rules.slice(0, REPORT_TOP)) lines.push(`  ${rule.rows}x ${rule.type} ${rule.merchantKey}  (${rule.sample})`);
  if (plan.rules.length > REPORT_TOP) lines.push(`  ... e mais ${plan.rules.length - REPORT_TOP}`);

  lines.push('Puladas:');
  lines.push(`  sem chave de estabelecimento: ${plan.skipped.sem_chave}`);
  lines.push(`  sem categoria: ${plan.skipped.sem_categoria}`);
  lines.push(`  já tinham regra: ${plan.skipped.ja_tem_regra}`);
  lines.push(`  linhas discordam entre si: ${plan.skipped.conflito}`);
  lines.push(`  chave fraca (prefixo antes do "*" apagado): ${plan.skipped.chave_fraca}`);
  return lines.join('\n');
}

export interface LearnArgs {
  userId?: string;
  from: string[];
  apply: boolean;
  undoFile?: string;
}

export const LEARN_HELP = `Cria regras do usuário a partir do que um backfill de categorias reclassificou.

  npm run learn:category-rules -- --user <id> --from <backfill-categories-*.json> [--from ...]   (dry-run)
  npm run learn:category-rules -- --user <id> --from <arquivo> --apply     (grava + learn-rules-<ts>.json)
  npm run learn:category-rules -- --undo <learn-rules-*.json>               (remove só as regras que o --apply criou)

--from  arquivo gerado pelo --apply do backfill:categories (repetível).
Só cria a regra quando todas as linhas do estabelecimento (mesmo tipo) estão na mesma categoria; nunca troca regra existente.`;

export function parseLearnArgs(argv: string[]): LearnArgs {
  const args: LearnArgs = { from: [], apply: false };
  const valueOf = (flag: string, index: number): string => {
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`${flag} exige um valor`);
    return value;
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--apply') args.apply = true;
    else if (flag === '--user') args.userId = valueOf(flag, i++);
    else if (flag === '--from') args.from.push(valueOf(flag, i++));
    else if (flag === '--undo') args.undoFile = valueOf(flag, i++);
    else throw new Error(`Opção desconhecida: ${flag}`);
  }

  if (args.undoFile) return { userId: args.userId, from: args.from, apply: args.apply, undoFile: args.undoFile };
  if (!args.userId) throw new Error('Informe --user <id>');
  if (args.from.length === 0) throw new Error('Informe ao menos um --from <arquivo do backfill>');
  return { userId: args.userId, from: args.from, apply: args.apply, undoFile: undefined };
}

const learnUndoSchema = z.object({
  version: z.literal(1),
  userId: z.string(),
  rules: z.array(z.object({
    merchantKey: z.string(),
    type: z.enum(['income', 'expense']),
    categoryId: z.string(),
    subCategoryId: z.string().nullable(),
  })),
});

export type LearnUndoFile = z.infer<typeof learnUndoSchema>;

export function parseLearnUndoFile(content: string): LearnUndoFile {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new Error('Arquivo de desfazer inválido (JSON ilegível)');
  }
  const parsed = learnUndoSchema.safeParse(json);
  if (!parsed.success) throw new Error('Arquivo de desfazer inválido (formato inesperado)');
  return parsed.data;
}
