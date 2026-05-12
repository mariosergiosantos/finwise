# Checklist Pré-Implementação

Use antes de alterar código.

- Identifique o módulo alvo, lib compartilhada ou fronteira de infraestrutura.
- Leia uma implementação similar antes de editar.
- Escolha a skill relevante em `.agents/skills/`.
- Verifique se a mudança toca auth, dados do usuário, IA, Prisma, uploads ou variáveis de ambiente.
- Confirme o menor escopo de teste útil.
- Se houver nova funcionalidade ou novos fluxos condicionais, planeje a cobertura necessária para preservar 90% global.
- Evite refatorações não relacionadas.
- Preserve mudanças não commitadas existentes do usuário.
