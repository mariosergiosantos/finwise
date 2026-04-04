"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthController = exports.loginSchema = exports.registerSchema = void 0;
const zod_1 = require("zod");
const argon2 = __importStar(require("argon2"));
const supabase_1 = require("../../lib/supabase");
exports.registerSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(6),
    currency: zod_1.z.string().default('BRL'),
});
exports.loginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string(),
});
class AuthController {
    static async register(request, reply) {
        const data = exports.registerSchema.parse(request.body);
        // Verifica se já existe
        const { data: existing } = await supabase_1.supabase
            .from('users')
            .select('id')
            .eq('email', data.email)
            .maybeSingle();
        if (existing) {
            return reply.status(409).send({ message: 'User already exists.' });
        }
        const password_hash = await argon2.hash(data.password);
        const { data: user, error } = await supabase_1.supabase
            .from('users')
            .insert({ email: data.email, password_hash, currency: data.currency })
            .select('id')
            .single();
        if (error)
            throw error;
        const token = await reply.jwtSign({ sub: user.id }, { expiresIn: '1d' });
        return reply.status(201).send({ userId: user.id, token });
    }
    static async login(request, reply) {
        const { email, password } = exports.loginSchema.parse(request.body);
        const { data: user } = await supabase_1.supabase
            .from('users')
            .select('id, password_hash')
            .eq('email', email)
            .maybeSingle();
        if (!user) {
            return reply.status(400).send({ message: 'Invalid credentials.' });
        }
        const valid = await argon2.verify(user.password_hash, password);
        if (!valid) {
            return reply.status(400).send({ message: 'Invalid credentials.' });
        }
        const token = await reply.jwtSign({ sub: user.id }, { expiresIn: '1d' });
        return reply.status(200).send({ token });
    }
}
exports.AuthController = AuthController;
