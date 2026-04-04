import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env';

/**
 * Cliente Supabase com a Service Role Key — tem acesso total,
 * bypassa Row Level Security. Use APENAS no backend/server-side.
 */
export const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

/**
 * Cria um cliente Supabase específico para o usuário logado.
 * Isso garante que as políticas RLS (Row Level Security) funcionem corretamente.
 */
export const getUserSupabase = (token: string) => {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
};
