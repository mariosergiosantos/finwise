#!/usr/bin/env node
// Gera um par de chaves Ed25519 (formato JWK) para cada um dos 7 microservicos e
// imprime as variaveis de ambiente prontas para colar no .env do host.
//
// Achado I5 (pentest 2026-09-26): o JWT interno service-to-service deixou de usar um
// unico INTERNAL_JWT_SECRET (HMAC) compartilhado pelos 7 servicos — quem o tivesse
// forjava qualquer `iss`. Agora cada servico assina com sua propria chave privada
// Ed25519, e quem verifica confia num mapa de chaves publicas por `iss`. Ver
// `<servico>/src/lib/internal-jwt.ts`.
//
// Uso:
//   node scripts/generate-internal-keys.mjs
//
// A saida traz, para cada servico, sua INTERNAL_JWT_PRIVATE_KEY (segredo — vai so no
// .env daquele servico/host) e, ao final, um unico INTERNAL_JWT_PUBLIC_KEYS com o mapa
// de todas as chaves publicas (nao e segredo — o mesmo valor vai em todos os 7
// servicos, incluindo admin-service e wealth-service mesmo eles nao verificando
// tokens hoje, para caso passem a receber chamadas internas no futuro).

import { generateKeyPairSync } from 'node:crypto';

const SERVICES = [
  'auth-service',
  'billing-service',
  'core-finance-service',
  'admin-service',
  'ai-service',
  'notification-service',
  'wealth-service',
];

const keyPairs = Object.fromEntries(
  SERVICES.map((service) => [
    service,
    generateKeyPairSync('ed25519', {
      publicKeyEncoding: { format: 'jwk' },
      privateKeyEncoding: { format: 'jwk' },
    }),
  ]),
);

console.log('# Gerado por scripts/generate-internal-keys.mjs — achado I5 (pentest 2026-09-26).');
console.log('# Cole cada linha no .env do host correspondente. Nao versione estes valores.\n');

console.log('# --- Chaves privadas: uma por servico, cada uma so no .env daquele servico ---\n');
for (const service of SERVICES) {
  const envVarName = `${service.toUpperCase().replaceAll('-', '_')}_INTERNAL_JWT_PRIVATE_KEY`;
  console.log(`${envVarName}=${JSON.stringify(keyPairs[service].privateKey)}`);
}

console.log('\n# --- Chave publica compartilhada: mesmo valor em todos os 7 servicos (nao e segredo) ---\n');
const publicKeys = Object.fromEntries(SERVICES.map((service) => [service, keyPairs[service].publicKey]));
console.log(`INTERNAL_JWT_PUBLIC_KEYS=${JSON.stringify(publicKeys)}`);
