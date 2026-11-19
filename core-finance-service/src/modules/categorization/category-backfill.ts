import { z } from 'zod';
import { normalizeForHints, suggestCategory } from './category-hints';

/** Subs de fallback (nome novo e antigo): a IA as usa quando nao sabe, entao podem ser trocadas. */
const FALLBACK_SUB_NAMES = new Set(['NAO CLASSIFICADO', 'OUTROS NAO CLASSIFICADO']);
const FALLBACK_PARENT_NAME = 'OUTROS';

export interface SystemCategory {
  id: string;
  name: string;
  parentId: string | null;
}

export interface BackfillRow {
  id: string;
  description: string;
  type: 'income' | 'expense';
  categoryId: string | null;
  subCategoryId: string | null;
  categorySource: 'user' | 'rule' | 'provider' | 'ai' | null;
  categoryConfidence: number | null;
  categoryLockedAt: Date | null;
  excludedFromTotals: boolean;
  transferGroupId: string | null;
  goalContributionId: string | null;
}

export interface PlannedChange {
  id: string;
  description: string;
  from: { categoryId: string | null; subCategoryId: string | null; categorySource: BackfillRow['categorySource']; categoryConfidence: number | null };
  to: { categoryId: string; subCategoryId: string };
  /** "Pai > Sub" do destino, para o relatorio. */
  target: string;
}

export type SkipReason = 'sem_palpite' | 'protegida' | 'ja_categorizada' | 'ja_no_destino' | 'categoria_ausente';

export interface BackfillPlan {
  changes: PlannedChange[];
  skipped: Record<SkipReason, number>;
}

const norm = normalizeForHints;

/**
 * Decide, linha a linha, o que o backfill muda. So troca o que e "vazio" (sem categoria, sem sub ou
 * fallback) ou o que o palpite declara corrigivel (`from`). Nunca toca no que o usuario decidiu,
 * nem em transferencias, aportes ou linhas fora dos totais.
 */
export function planCategoryBackfill(
  rows: BackfillRow[],
  categories: SystemCategory[],
  options: { ownerNames?: string[] } = {},
): BackfillPlan {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const parents = new Map(categories.filter((c) => !c.parentId).map((c) => [norm(c.name), c]));
  const subs = new Map(categories.filter((c) => c.parentId).map((c) => [`${c.parentId}:${norm(c.name)}`, c]));

  const plan: BackfillPlan = {
    changes: [],
    skipped: { sem_palpite: 0, protegida: 0, ja_categorizada: 0, ja_no_destino: 0, categoria_ausente: 0 },
  };

  for (const row of rows) {
    if (row.categoryLockedAt || row.categorySource === 'user') {
      plan.skipped.protegida++;
      continue;
    }

    const hint = suggestCategory({ description: row.description, type: row.type }, { ownerNames: options.ownerNames });
    // Transferencia, aporte e linha fora dos totais so entram quando o palpite diz que e o caso dela
    // (pagamento de fatura): categorizar nao muda o que ja foi excluido dos totais.
    if ((row.excludedFromTotals || row.transferGroupId || row.goalContributionId) && !hint?.allowExcluded) {
      plan.skipped.protegida++;
      continue;
    }
    if (!hint) {
      plan.skipped.sem_palpite++;
      continue;
    }

    const parent = parents.get(norm(hint.parent));
    const sub = parent ? subs.get(`${parent.id}:${norm(hint.sub)}`) : undefined;
    if (!parent || !sub) {
      plan.skipped.categoria_ausente++;
      continue;
    }

    if (row.categoryId === parent.id && row.subCategoryId === sub.id) {
      plan.skipped.ja_no_destino++;
      continue;
    }

    const currentParent = row.categoryId ? byId.get(row.categoryId) : undefined;
    const currentSub = row.subCategoryId ? byId.get(row.subCategoryId) : undefined;
    const replaceable =
      !row.categoryId
      || (!row.subCategoryId && row.categoryId === parent.id)
      || (!currentSub && !!currentParent && norm(currentParent.name) === FALLBACK_PARENT_NAME)
      || (!!currentSub && FALLBACK_SUB_NAMES.has(norm(currentSub.name)))
      || (!!currentSub && (hint.from ?? []).some((name) => norm(name) === norm(currentSub.name)));

    if (!replaceable) {
      plan.skipped.ja_categorizada++;
      continue;
    }

    plan.changes.push({
      id: row.id,
      description: row.description,
      from: {
        categoryId: row.categoryId,
        subCategoryId: row.subCategoryId,
        categorySource: row.categorySource,
        categoryConfidence: row.categoryConfidence,
      },
      to: { categoryId: parent.id, subCategoryId: sub.id },
      target: `${parent.name} > ${sub.name}`,
    });
  }

  return plan;
}

const SKIP_LABELS: Record<SkipReason, string> = {
  sem_palpite: 'sem palpite',
  protegida: 'protegidas (escolha do usuário, transferência, aporte ou fora dos totais)',
  ja_categorizada: 'já categorizadas',
  ja_no_destino: 'já no destino',
  categoria_ausente: 'categoria de destino ausente (rode a migration)',
};

const SAMPLES_PER_TARGET = 3;

export function formatBackfillReport(plan: BackfillPlan, options: { apply: boolean }): string {
  const byTarget = new Map<string, PlannedChange[]>();
  for (const change of plan.changes) byTarget.set(change.target, [...(byTarget.get(change.target) ?? []), change]);

  const lines = [options.apply ? 'APLICADO' : 'DRY-RUN (nada foi gravado; use --apply)', `Reclassificações: ${plan.changes.length}`];
  for (const [target, changes] of [...byTarget].sort((a, b) => b[1].length - a[1].length)) {
    lines.push(`  ${target}: ${changes.length}`);
    for (const change of changes.slice(0, SAMPLES_PER_TARGET)) lines.push(`    - ${change.description}`);
  }

  lines.push('Puladas:');
  for (const reason of Object.keys(SKIP_LABELS) as SkipReason[]) lines.push(`  ${SKIP_LABELS[reason]}: ${plan.skipped[reason]}`);
  return lines.join('\n');
}

export interface BackfillArgs {
  userId?: string;
  all: boolean;
  apply: boolean;
  ownerNames: string[];
  undoFile?: string;
}

export const BACKFILL_HELP = `Reclassifica transações antigas com as categorias padrão novas (palpites determinísticos).

  npm run backfill:categories -- --user <id> [--owner "Nome Titular"]            (dry-run, não grava)
  npm run backfill:categories -- --user <id> [--owner ...] --apply                (grava + backfill-categories-<ts>.json)
  npm run backfill:categories -- --all [--owner ...] [--apply]                    (todos os usuários)
  npm run backfill:categories -- --undo <arquivo.json>                            (desfaz o que o --apply gravou)

--owner  nome do titular (repetível): PIX com esse nome é transferência entre contas próprias e fica de fora.
Só troca linhas sem categoria, sem subcategoria ou em "Não Classificado"; não toca no que o usuário escolheu.`;

export function parseBackfillArgs(argv: string[]): BackfillArgs {
  const args: BackfillArgs = { all: false, apply: false, ownerNames: [] };
  const valueOf = (flag: string, index: number): string => {
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`${flag} exige um valor`);
    return value;
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--apply') args.apply = true;
    else if (flag === '--all') args.all = true;
    else if (flag === '--user') args.userId = valueOf(flag, i++);
    else if (flag === '--owner') args.ownerNames.push(valueOf(flag, i++));
    else if (flag === '--undo') args.undoFile = valueOf(flag, i++);
    else throw new Error(`Opção desconhecida: ${flag}`);
  }

  if (args.undoFile) return { userId: args.userId, all: args.all, apply: args.apply, ownerNames: args.ownerNames, undoFile: args.undoFile };
  if (args.all && args.userId) throw new Error('Use --user <id> ou --all, não os dois');
  if (!args.all && !args.userId) throw new Error('Informe --user <id> ou --all (o script não roda no banco inteiro por padrão)');
  return { userId: args.userId, all: args.all, apply: args.apply, ownerNames: args.ownerNames, undoFile: undefined };
}

const undoFileSchema = z.object({
  version: z.literal(1),
  changes: z.array(z.object({
    id: z.string(),
    from: z.object({
      categoryId: z.string().nullable(),
      subCategoryId: z.string().nullable(),
      categorySource: z.enum(['user', 'rule', 'provider', 'ai']).nullable(),
      categoryConfidence: z.number().nullable(),
    }),
    to: z.object({ categoryId: z.string(), subCategoryId: z.string() }),
  })),
});

export type UndoFile = z.infer<typeof undoFileSchema>;

export function parseUndoFile(content: string): UndoFile {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new Error('Arquivo de desfazer inválido (JSON ilegível)');
  }
  const parsed = undoFileSchema.safeParse(json);
  if (!parsed.success) throw new Error('Arquivo de desfazer inválido (formato inesperado)');
  return parsed.data;
}
