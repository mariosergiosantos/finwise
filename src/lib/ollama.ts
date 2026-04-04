import { Ollama } from "ollama";

const ollamaHost = process.env.OLLAMA_HOST || "http://localhost:11434";

export const ollamaClient = new Ollama({
  host: ollamaHost,
});

export const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3";
