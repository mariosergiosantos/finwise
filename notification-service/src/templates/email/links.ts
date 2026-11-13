import { env } from '../../config/env';

/**
 * Link absoluto para uma rota do portal, ou `null` quando `APP_PUBLIC_URL` nao esta
 * configurada (o e-mail entao mantem a instrucao em texto, sem botao).
 */
export function appLink(path: string): string | null {
  const base = env.APP_PUBLIC_URL;
  if (!base) return null;
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

/** URL externa so e usada se for https; qualquer outra coisa (javascript:, http:, lixo) e descartada. */
export function safeHttpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}
