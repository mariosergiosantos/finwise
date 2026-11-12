export const INSTITUTION_COLORS = [
  "#6366f1", "#f59e0b", "#10b981", "#ef4444",
  "#8b5cf6", "#06b6d4", "#f97316", "#64748b",
];

export function suggestSigla(name: string): string {
  return name.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase();
}
