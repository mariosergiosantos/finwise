# Consentimentos e Auditoria

Fluxos de consentimento neste backend devem preservar:

- leitura por `userId`;
- defaults falsos quando ainda nao houver registro;
- atualizacao parcial apenas das chaves enviadas;
- criacao de `consentLog` somente quando houver mudanca real;
- captura de `ipAddress` e `userAgent` sem vazar payloads desnecessarios.

Checklist:

- `updateConsentsSchema` continua sendo a fronteira de validacao.
- `userConsent.upsert` preserva o estado atual das chaves nao enviadas.
- O diff de consentimento nao grava entradas redundantes no log.
- O retorno ao cliente reflete os valores persistidos e `updatedAt`.
