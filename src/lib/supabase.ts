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
