"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getUserSupabase = exports.supabase = void 0;
const supabase_js_1 = require("@supabase/supabase-js");
const env_1 = require("../config/env");
/**
 * Cliente Supabase com a Service Role Key — tem acesso total,
 * bypassa Row Level Security. Use APENAS no backend/server-side.
 */
exports.supabase = (0, supabase_js_1.createClient)(env_1.env.SUPABASE_URL, env_1.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
    },
});
/**
 * Cria um cliente Supabase específico para o usuário logado.
 * Isso garante que as políticas RLS (Row Level Security) funcionem corretamente.
 */
const getUserSupabase = (token) => {
    return (0, supabase_js_1.createClient)(env_1.env.SUPABASE_URL, env_1.env.SUPABASE_SERVICE_ROLE_KEY, {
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
exports.getUserSupabase = getUserSupabase;
