# Revisão de Feature de IA

Use ao adicionar ou alterar um fluxo com IA.

- O prompt contém apenas o input necessário sanitizado.
- O provedor é acessado através de `aiAdapter.generate`.
- A saída JSON tem um schema explícito.
- A saída parseada é validada com Zod.
- IDs e categorias são resolvidos contra dados locais confiáveis.
- Falha retorna um fallback conservador.
- Testes cobrem JSON válido, JSON inválido, falha do provedor e baixa confiança.
- Logs incluem provedor, duração, contagens e contexto conciso apenas.
