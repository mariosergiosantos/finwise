# Contratos de Prompt

Requisitos do prompt:

- Declare o papel brevemente.
- Declare os dados de entrada.
- Declare restrições rígidas, especialmente "use apenas estas categorias" ou "não invente".
- Declare o formato JSON exato.
- Para arrays, exija ordenação estável ou um campo `index`.
- Para confiança, exija um número de 0 a 1.
- Para categorização com categorias vindas do banco, forneça IDs no prompt e exija `categoryId` e `subCategoryId` obrigatórios e exatos na resposta.
- Solicite apenas JSON, sem markdown ou explicação.

Evite:

- Pedir ao modelo para navegar ou verificar fatos a menos que o runtime tenha uma ferramenta real de recuperação.
- Persistir ou registrar em log o texto completo do prompt.
- Usar saída em linguagem natural quando o código espera JSON.

Mesmo quando o prompt exigir IDs exatos, valide localmente a resposta do modelo antes de usar ou persistir.
