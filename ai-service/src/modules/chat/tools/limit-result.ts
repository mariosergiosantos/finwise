const TRUNCATION_NOTE = 'Resultado reduzido por tamanho. Para ver o restante, refine o filtro ou o período.';

/** Todas as listas do valor (em qualquer profundidade), para podermos encurtar a maior. */
function collectArrays(value: unknown, found: unknown[][] = []): unknown[][] {
  if (Array.isArray(value)) {
    found.push(value);
    for (const item of value) collectArrays(item, found);
  } else if (value && typeof value === 'object') {
    for (const child of Object.values(value)) collectArrays(child, found);
  }
  return found;
}

const sizeOf = (json: string): number => Buffer.byteLength(json, 'utf8');

/**
 * Mantem o resultado de uma ferramenta dentro do orcamento de bytes que vai para a IA: corta
 * pela metade a MAIOR lista ate caber, e marca `truncated`. Nunca devolve JSON quebrado.
 */
export function limitToolResult(value: unknown, maxBytes: number): { json: string; truncated: boolean } {
  const json = JSON.stringify(value);
  if (sizeOf(json) <= maxBytes) {
    return { json, truncated: false };
  }

  const copy = JSON.parse(json) as Record<string, unknown>;

  for (let attempt = 0; attempt < 60; attempt++) {
    const largest = collectArrays(copy).reduce<unknown[] | undefined>(
      (best, list) => (list.length > (best?.length ?? 1) ? list : best),
      undefined,
    );
    if (!largest) break;

    largest.length = Math.max(1, Math.floor(largest.length / 2));
    if (copy && typeof copy === 'object' && !Array.isArray(copy)) {
      copy.truncated = true;
      copy.note = TRUNCATION_NOTE;
    }

    const shrunk = JSON.stringify(copy);
    if (sizeOf(shrunk) <= maxBytes) {
      return { json: shrunk, truncated: true };
    }
  }

  return { json: JSON.stringify({ truncated: true, note: TRUNCATION_NOTE }), truncated: true };
}
