---
name: file-import-workflow
description: Use ao alterar upload de arquivos, parsing de faturas PDF, CSV ou xlsx, importação de transações, arquivos importados ou conciliação de fatura no core-finance-service.
---

# Importação de arquivos (core-finance-service)

Upload e parsing precisam ser seguros e resistentes a arquivo malformado.

## Workflow

1. Feature gate antes de aceitar o upload: `checkFeature(FEATURE_KEYS.INVOICE_PARSING)` (chave
   `invoice_parsing`), como em `src/modules/invoices/invoice.routes.ts`.
2. Valide tipo e tamanho; tipo não aceito devolve 400 na hora.
3. Faça o parse com `src/lib/file-parser.ts`, dentro de try/catch.
4. Erro de parsing: registre status `failed` em `ImportedFile`, sem propagar exceção não tratada.
5. Categorize as transações extraídas pelo `TransactionCategorizer` (regras aprendidas → IA, skill
   `ai-json-workflow`) e valide a categoria com Zod, com fallback para a categoria padrão.
6. Salve com `userId` e `importedFileId`; atualize `ImportedFile` para `completed` com a contagem.
7. Teste com arquivo inválido, arquivo vazio e IA indisponível.

## Regras

- `ImportedFile` reflete o status real (`processing`, `completed`, `failed`).
- Salvar a revisão no hub é UMA chamada: `POST /transactions/bulk` com `importedFile` (metadados do arquivo) cria o
  registro e as transações no mesmo `$transaction` e devolve `importedFileId`; lote recusado (cota, validação) ou
  falha não deixa registro no histórico. `importedFileId` de um arquivo já criado continua aceito (hub antigo).
- Data de cada lançamento importado = data da compra; parcela 2 em diante de fatura (descrição "03/09", mês da fatura escolhido na importação) vai para o dia 24 do mês anterior ao vencimento, como o Open Finance e a conciliação (`transactions/installment-import.ts`, aplicado no `/transactions/bulk` e na checagem `/transactions/duplicates`; histórico: `npm run backfill:installments`, dry-run por padrão).
- Conciliação de fatura (`src/modules/reconciliation/`) compara o arquivo do banco (xlsx/csv) com a
  fatura e usa o mesmo gate `invoice_parsing`. A leitura só libera a correção se o total fechar com o líquido ou com a
  soma só das compras (o Itaú não desconta o cashback do total); pagamento da fatura é ignorado pelo leitor.
- Nunca registre em log o conteúdo do arquivo.
