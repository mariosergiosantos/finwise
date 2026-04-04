"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.env = void 0;
const zod_1 = require("zod");
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const envSchema = zod_1.z.object({
    NODE_ENV: zod_1.z.enum(['development', 'test', 'production']).default('development'),
    PORT: zod_1.z.coerce.number().default(3333),
    SUPABASE_URL: zod_1.z.string().url().default('https://placeholder.supabase.co'),
    SUPABASE_SERVICE_ROLE_KEY: zod_1.z.string().min(1).default('placeholder-key'),
    ENCRYPTION_KEY: zod_1.z.string().length(32),
    GEMINI_API_KEY: zod_1.z.string().min(1).default('dummykeystring'),
    JWT_SECRET: zod_1.z.string().min(1),
    OLLAMA_HOST: zod_1.z.string().url().default('http://localhost:11434'),
    OLLAMA_MODEL: zod_1.z.string().min(1).default('llama3'),
});
const _env = envSchema.safeParse(process.env);
if (!_env.success) {
    console.error('❌ Invalid environment variables', _env.error.format());
    throw new Error('Invalid environment variables.');
}
exports.env = _env.data;
