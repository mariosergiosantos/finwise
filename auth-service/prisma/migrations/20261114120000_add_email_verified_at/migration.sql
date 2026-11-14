-- Confirmacao de e-mail (aditiva): NULL = ainda nao confirmado. Contas existentes ficam
-- nao confirmadas e passam a ver o aviso no app; nada e bloqueado por isso.
ALTER TABLE "users" ADD COLUMN "email_verified_at" TIMESTAMP(3);
