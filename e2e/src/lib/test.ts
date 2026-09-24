import { APIRequestContext, test as base } from '@playwright/test';
import { config } from '../config';
import { registrar, Sessao } from './sessao';

// Um APIRequestContext por usuario: o refresh token e cookie, e dividir o
// contexto faria um usuario sobrescrever a sessao do outro sem erro.
export const test = base.extend<{ novaSessao: () => Promise<Sessao> }>({
  novaSessao: async ({ playwright }, use) => {
    const contextos: APIRequestContext[] = [];
    await use(async () => {
      const request = await playwright.request.newContext({ baseURL: config.gatewayUrl });
      contextos.push(request);
      return registrar(request);
    });
    for (const contexto of contextos) await contexto.dispose();
  },
});

export { expect } from '@playwright/test';
