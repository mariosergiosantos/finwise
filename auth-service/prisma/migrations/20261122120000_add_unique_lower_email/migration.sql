-- AUTH-02 (aditiva): unicidade do e-mail sem distincao de caixa.
-- O codigo passa a gravar e buscar o e-mail em minusculas; este indice faz o banco
-- recusar "Ana@x.com" quando "ana@x.com" ja existe (a corrida de cadastro vira P2002).
--
-- Contas antigas gravadas com maiusculas continuam validas: o indice e sobre lower(email)
-- e nada e reescrito nem apagado. Se ja houver duplicatas por caixa, o indice NAO e criado
-- e a migration emite um aviso (nunca falha): a limpeza dessas contas e decisao manual, e a
-- aplicacao segue protegida pela checagem insensivel a caixa no cadastro.
-- A versao anterior do servico ignora o indice.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "users" GROUP BY lower("email") HAVING count(*) > 1
  ) THEN
    RAISE WARNING 'AUTH-02: ha e-mails duplicados por caixa em "users"; indice users_email_lower_key NAO criado. Resolva as duplicatas e crie o indice manualmente: CREATE UNIQUE INDEX users_email_lower_key ON "users" (lower("email"));';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS "users_email_lower_key" ON "users" (lower("email"));
  END IF;
END
$$;
