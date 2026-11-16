// Modelos de raciocinio (ex.: Qwen3) podem devolver o "pensamento" dentro do content.
export const THINK_BLOCK = /<think>[\s\S]*?(<\/think>|$)/gi;

/**
 * Extrai o primeiro objeto JSON de um texto de modelo, tolerando cercas de markdown e
 * texto ao redor. Retorna `undefined` se nao houver JSON parseavel. O resultado e nao
 * confiavel: valide com Zod antes de usar.
 */
export function extractJsonObject(text: string): unknown {
  const cleaned = text.replace(THINK_BLOCK, '').replace(/```(?:json)?/gi, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return undefined;

  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return undefined;
  }
}
