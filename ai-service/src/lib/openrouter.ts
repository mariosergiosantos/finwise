import { env } from '../config/env';
import { createOpenAICompatibleClient } from './openai-compatible';

export const OPENROUTER_MODEL = env.OPENROUTER_MODEL;

export const openrouterClient = createOpenAICompatibleClient({
  name: 'OpenRouter',
  baseUrl: env.OPENROUTER_BASE_URL,
  apiKey: env.OPENROUTER_API_KEY,
  model: OPENROUTER_MODEL,
  jsonMode: 'response_format',
});
