// Windows registers a symbol key by its place on a US keyboard, so on other layouts (ABNT2: ' is elsewhere) it never fires.
// Only = and - sit in the same place.
export function isLayoutKey(accel: string | undefined): boolean {
  const s = String(accel || '');
  const key = s === '+' || s.endsWith('++') ? '+' : s.split('+').pop() || '';
  return key.length === 1 && !/^[A-Za-z0-9=-]$/.test(key);
}
