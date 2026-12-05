/**
 * Guilt-free picking for "choose up to N": when the limit is reached, a new pick
 * replaces the oldest one instead of being blocked.
 */
export function toggleWithSwap(selected: readonly string[], id: string, max: number): { next: string[]; swappedOut?: string } {
  if (selected.includes(id)) return { next: selected.filter((x) => x !== id) };
  if (selected.length < max) return { next: [...selected, id] };
  const [oldest, ...rest] = selected;
  return { next: [...rest, id], swappedOut: oldest };
}
