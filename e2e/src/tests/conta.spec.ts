import { config } from '../config';
import { PNG_1X1, TEXTO_PLANO } from '../fixtures/arquivos';
import { esperarStatus, lerJson } from '../lib/http';
import { api, refreshTokenAtual, renovarToken } from '../lib/sessao';
import { expect, test } from '../lib/test';

interface Me {
  email: string;
  profile: { displayName: string; avatarUrl: string | null } | null;
  onboarding: { completedSteps: string[]; completedAt: string | null; dismissedAt: string | null };
}

test('login, renovacao de sessao e logout', async ({ novaSessao, playwright }) => {
  const s = await novaSessao();

  await test.step('login com a senha do cadastro', async () => {
    const corpo = await lerJson<{ token: string }>(
      await s.request.post('/auth/login', { data: { email: s.email, password: s.senha } }),
      200,
    );
    s.token = corpo.token;
  });

  await test.step('senha errada e recusada', async () => {
    const resposta = await s.request.post('/auth/login', { data: { email: s.email, password: 'errada123' } });
    expect(resposta.status()).toBe(400);
    expect(await resposta.json()).toEqual({ message: 'Invalid credentials.' });
  });

  let refreshAntigo: string | undefined;
  await test.step('renovar troca o refresh token', async () => {
    refreshAntigo = await refreshTokenAtual(s);
    expect(refreshAntigo, 'login deveria deixar o cookie refresh_token').toBeTruthy();
    await renovarToken(s);
    expect(await refreshTokenAtual(s)).not.toBe(refreshAntigo);
  });

  await test.step('refresh token ja trocado nao funciona mais', async () => {
    const outro = await playwright.request.newContext({
      baseURL: config.gatewayUrl,
      extraHTTPHeaders: { Cookie: `refresh_token=${refreshAntigo}` },
    });
    try {
      await esperarStatus(await outro.post('/auth/refresh'), 401);
    } finally {
      await outro.dispose();
    }
  });

  await test.step('logout impede nova renovacao', async () => {
    const refreshAntesDoLogout = await refreshTokenAtual(s);

    await esperarStatus(await s.request.post('/auth/logout'), 204);
    await esperarStatus(await s.request.post('/auth/refresh'), 401);

    // O logout faz clearCookie no contexto original, entao o proximo /auth/refresh
    // dele ja vai sem cookie. Para testar a revogacao de verdade, reenvia o refresh
    // token capturado antes do logout a partir de um contexto novo.
    const outro = await playwright.request.newContext({
      baseURL: config.gatewayUrl,
      extraHTTPHeaders: { Cookie: `refresh_token=${refreshAntesDoLogout}` },
    });
    try {
      await esperarStatus(await outro.post('/auth/refresh'), 401);
    } finally {
      await outro.dispose();
    }
  });
});

test('perfil e troca de senha', async ({ novaSessao }) => {
  const s = await novaSessao();

  await test.step('altera o nome de exibicao', async () => {
    await esperarStatus(await api.put(s, '/auth/me', { displayName: 'Pessoa E2E' }), 200);
    const me = await lerJson<Me>(await api.get(s, '/auth/me'), 200);
    expect(me.profile?.displayName).toBe('Pessoa E2E');
  });

  await test.step('troca de senha exige a senha atual', async () => {
    const resposta = await api.put(s, '/auth/password', { currentPassword: 'errada123', newPassword: 'NovaSenha!456' });
    expect(resposta.status()).toBe(400);
    expect(await resposta.json()).toEqual({ message: 'Senha atual incorreta.' });
  });

  await test.step('troca de senha vale no proximo login', async () => {
    await esperarStatus(await api.put(s, '/auth/password', { currentPassword: s.senha, newPassword: 'NovaSenha!456' }), 204);
    await esperarStatus(await s.request.post('/auth/login', { data: { email: s.email, password: s.senha } }), 400);
    await esperarStatus(await s.request.post('/auth/login', { data: { email: s.email, password: 'NovaSenha!456' } }), 200);
  });
});

test('avatar', async ({ novaSessao }) => {
  const s = await novaSessao();

  await test.step('aceita PNG e grava no perfil', async () => {
    const corpo = await lerJson<{ avatarUrl: string }>(await api.upload(s, '/auth/avatar', PNG_1X1), 200);
    expect(corpo.avatarUrl).toMatch(/^data:image\/png;base64,/);
    const me = await lerJson<Me>(await api.get(s, '/auth/me'), 200);
    expect(me.profile?.avatarUrl).toBe(corpo.avatarUrl);
  });

  await test.step('recusa arquivo que nao e imagem', async () => {
    const resposta = await api.upload(s, '/auth/avatar', TEXTO_PLANO);
    expect(resposta.status()).toBe(400);
    expect(await resposta.json()).toEqual({ message: 'Tipo de arquivo nao suportado. Use JPEG, PNG, GIF ou WebP.' });
  });
});

test('onboarding guiado', async ({ novaSessao }) => {
  const s = await novaSessao();
  const passos = ['account', 'categories', 'transaction', 'budget'];

  await test.step('passo inexistente e recusado', async () => {
    await esperarStatus(await api.post(s, '/auth/onboarding/steps/passo-inventado'), 400);
  });

  await test.step('concluir os 4 passos marca o onboarding como completo', async () => {
    for (const passo of passos) {
      await esperarStatus(await api.post(s, `/auth/onboarding/steps/${passo}`), 200);
    }
    const me = await lerJson<Me>(await api.get(s, '/auth/me'), 200);
    expect([...me.onboarding.completedSteps].sort()).toEqual([...passos].sort());
    expect(me.onboarding.completedAt).not.toBeNull();
  });

  await test.step('dispensar grava a data', async () => {
    const estado = await lerJson<Me['onboarding']>(await api.post(s, '/auth/onboarding/dismiss'), 200);
    expect(estado.dismissedAt).not.toBeNull();
  });
});

test('consentimentos de privacidade', async ({ novaSessao }) => {
  const s = await novaSessao();

  await test.step('usuario novo comeca sem consentimentos', async () => {
    const consentimentos = await lerJson<Record<string, unknown>>(await api.get(s, '/me/consents'), 200);
    expect(consentimentos).toMatchObject({
      cookiesFunctional: false,
      cookiesAnalytics: false,
      marketingEmails: false,
      aiProcessing: false,
    });
  });

  await test.step('liga o processamento por IA', async () => {
    const atualizado = await lerJson<{ aiProcessing: boolean; updatedAt: string }>(
      await api.post(s, '/me/consents', { aiProcessing: true }),
      200,
    );
    expect(atualizado.aiProcessing).toBe(true);
    expect(atualizado.updatedAt).toBeTruthy();
    const lido = await lerJson<{ aiProcessing: boolean }>(await api.get(s, '/me/consents'), 200);
    expect(lido.aiProcessing).toBe(true);
  });
});
