---
description: Revisão de feature de IA — execute ao adicionar ou alterar um fluxo com AIAdapter.
allowed-tools: Read, Glob, Grep
---

Revise o fluxo de IA atual verificando:

- O prompt contém apenas o input necessário sanitizado.
- O provedor é acessado através de `aiAdapter.generate`.
- A saída JSON tem um schema explícito.
- A saída parseada é validada com Zod.
- IDs e categorias são resolvidos contra dados locais confiáveis.
- Falha retorna um fallback conservador.
- Testes cobrem JSON válido, JSON inválido, falha do provedor e baixa confiança.
- Logs incluem provedor, duração, contagens e contexto conciso apenas.
