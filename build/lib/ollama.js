"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OLLAMA_MODEL = exports.ollamaClient = void 0;
const ollama_1 = require("ollama");
const ollamaHost = process.env.OLLAMA_HOST || "http://localhost:11434";
exports.ollamaClient = new ollama_1.Ollama({
    host: ollamaHost,
});
exports.OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3";
