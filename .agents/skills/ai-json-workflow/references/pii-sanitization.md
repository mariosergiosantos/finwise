# Sanitização de PII

Sanitize antes de prompts e logs:

- CPF
- CNPJ
- email
- telefone
- números longos de conta/cartão
- conteúdo completo de arquivos quando apenas transações extraídas são necessárias

Prefira placeholders como `[CPF]`, `[CNPJ]`, `[EMAIL]` e `[NUM_CONTA]`.

Registre em log contagens, provedores, durações e descrições normalizadas curtas. Evite uploads brutos, prompts brutos, senhas, JWTs, refresh tokens e chaves de criptografia.
