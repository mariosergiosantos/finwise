/** "Maria Silva" -> "MS"; nome de uma palavra ou só o e-mail -> as duas primeiras letras. */
export function getInitials(displayName?: string, email?: string): string {
  const base = displayName?.trim() || email?.split("@")[0] || "";
  if (!base) return "??";
  const words = base.split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}` : base.substring(0, 2);
  return letters.toUpperCase();
}
