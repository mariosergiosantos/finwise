import { env } from '../config/env';
import { createOpenAICompatibleClient } from './openai-compatible';

// LM Studio expoe uma API compativel com OpenAI (`/v1/chat/completions`).
// O modelo (ex.: Qwen3 ou Gemma 4) e o id listado em `lms ls` / `GET /v1/models`.
export const LMSTUDIO_MODEL = env.LMSTUDIO_MODEL;

export const lmstudioClient = createOpenAICompatibleClient({
  name: 'LMStudio',
  baseUrl: env.LMSTUDIO_BASE_URL ?? 'http://localhost:1234/v1',
  // So necessario se "Require authentication" estiver ligado no servidor do LM Studio.
  apiKey: env.LMSTUDIO_API_KEY,
  model: LMSTUDIO_MODEL,
  // O LM Studio recusa `response_format: { type: 'json_object' }`.
  jsonMode: 'system_prompt',
  reasoningEffort: env.LMSTUDIO_REASONING_EFFORT,
});
