import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env';

let logger: any = null;

function getLogger() {
  if (!logger) {
    try {
      const { createServiceLogger } = require('./logger-instance');
      logger = createServiceLogger('Supabase');
    } catch {
      // Logger ainda não foi inicializado
      return null;
    }
  }
  return logger;
}

/**
 * Cliente Supabase com a Service Role Key — tem acesso total,
 * bypassa Row Level Security. Use APENAS no backend/server-side.
 */
export const supabase = (() => {
  try {
    getLogger()?.debug({ url: env.SUPABASE_URL }, 'Initializing admin Supabase client');
    const client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    getLogger()?.info('Admin Supabase client initialized successfully');
    return client;
  } catch (error: any) {
    getLogger()?.error({ error: error.message }, 'Failed to initialize admin Supabase client');
    throw error;
  }
})();

/**
 * Cria um cliente Supabase específico para o usuário logado.
 * Isso garante que as políticas RLS (Row Level Security) funcionem corretamente.
 */
export const getUserSupabase = (token: string) => {
  try {
    const client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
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
    getLogger()?.debug('Created user-scoped Supabase client');
    return client;
  } catch (error: any) {
    getLogger()?.error({ error: error.message }, 'Failed to create user-scoped Supabase client');
    throw error;
  }
};
