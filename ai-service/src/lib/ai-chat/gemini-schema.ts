const ALLOWED_KEYS = new Set(['type', 'description', 'enum', 'properties', 'required', 'items', 'nullable', 'minimum', 'maximum']);

/**
 * O Gemini aceita so um subconjunto do OpenAPI/JSON Schema. Remove `$schema`,
 * `additionalProperties`, `default`, etc. e converte `anyOf: [X, null]` em `X + nullable`.
 */
export function toGeminiSchema(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return {};
  const source = schema as Record<string, unknown>;

  const anyOf = (source.anyOf ?? source.oneOf) as unknown[] | undefined;
  if (Array.isArray(anyOf)) {
    const nonNull = anyOf.filter((item) => (item as { type?: string })?.type !== 'null');
    if (nonNull.length === 1) {
      return { ...toGeminiSchema(nonNull[0]), ...(nonNull.length !== anyOf.length ? { nullable: true } : {}) };
    }
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (!ALLOWED_KEYS.has(key)) continue;

    if (key === 'properties' && value && typeof value === 'object') {
      result.properties = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([name, child]) => [name, toGeminiSchema(child)]),
      );
    } else if (key === 'items') {
      result.items = toGeminiSchema(value);
    } else if (key === 'type' && Array.isArray(value)) {
      const nonNull = value.filter((item) => item !== 'null');
      result.type = nonNull[0] ?? 'string';
      if (nonNull.length !== value.length) result.nullable = true;
    } else {
      result[key] = value;
    }
  }

  return result;
}
