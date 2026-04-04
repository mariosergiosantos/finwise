"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.aiAdapter = exports.AIAdapter = void 0;
const gemini_1 = require("./gemini");
const ollama_1 = require("./ollama");
class GeminiProvider {
    name = 'gemini';
    async generate(prompt, options) {
        const result = await gemini_1.geminiModel.generateContent(prompt);
        return result.response.text();
    }
}
class OllamaProvider {
    name = 'ollama';
    async generate(prompt, options) {
        const response = await ollama_1.ollamaClient.generate({
            model: ollama_1.OLLAMA_MODEL,
            prompt: prompt,
            stream: false,
            format: options?.format,
        });
        return response.response;
    }
}
class AIAdapter {
    providers;
    constructor() {
        this.providers = [
            new GeminiProvider(),
            new OllamaProvider()
        ];
    }
    async generate(prompt, options) {
        let lastError = null;
        for (const provider of this.providers) {
            try {
                console.log(`[AIAdapter] Tentando gerar conteúdo com: ${provider.name}`);
                const text = await provider.generate(prompt, options);
                return { text, provider: provider.name };
            }
            catch (error) {
                console.error(`[AIAdapter] Erro no provedor ${provider.name}:`, error.message);
                lastError = error;
                // Continua para o próximo provedor (fallback)
            }
        }
        throw new Error(`[AIAdapter] Todos os provedores falharam. Último erro: ${lastError?.message}`);
    }
}
exports.AIAdapter = AIAdapter;
exports.aiAdapter = new AIAdapter();
