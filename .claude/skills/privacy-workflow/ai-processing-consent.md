# Consentimento para IA

O parse de faturas ja depende de consentimento:

- `src/modules/invoices/invoice.controller.ts` consulta `userConsent.aiProcessing`;
- se o campo for `false`, o fluxo retorna `403` com `AI_PROCESSING_DISABLED`.

Ao introduzir novos fluxos com IA:

- cheque primeiro se o dado enviado para IA depende de consentimento explicito;
- aplique o mesmo bloqueio antes de parse, upload ou chamada ao `aiAdapter`;
- prefira mensagem e codigo de erro estaveis para o frontend;
- teste o caminho permitido e o caminho bloqueado.
