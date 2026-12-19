/** Escapes user input for safe use inside a RegExp (e.g. a search box). */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
