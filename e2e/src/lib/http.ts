import { APIResponse, expect } from '@playwright/test';

export async function esperarStatus(resposta: APIResponse, status: number): Promise<void> {
  expect(resposta.status(), `${resposta.url()} respondeu ${resposta.status()}: ${await resposta.text()}`).toBe(status);
}

export async function lerJson<T>(resposta: APIResponse, status: number): Promise<T> {
  await esperarStatus(resposta, status);
  return (await resposta.json()) as T;
}
