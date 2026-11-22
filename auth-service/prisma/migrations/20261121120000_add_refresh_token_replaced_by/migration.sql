-- AUTH-05 (aditiva): sucessor do refresh token na rotacao. NULL nas linhas
-- existentes e nas revogacoes explicitas (logout, troca de senha, exclusao).
-- A versao anterior do servico ignora a coluna.
ALTER TABLE "refresh_tokens" ADD COLUMN "replaced_by_id" UUID;
