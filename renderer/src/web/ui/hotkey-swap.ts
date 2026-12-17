// Puro (scripts/test-hotkey-swap.mjs).
export type HotkeyMap = Readonly<Record<string, string>>;

// As ações globais pedem um modificador, a não ser F1-F24 e as teclas de navegação.
const BARE_OK = /^(F([1-9]|1\d|2[0-4])|PageUp|PageDown|Home|End|Insert|Capslock)$/i;
const fitsAction = (key: string): boolean => !key || key.includes('+') || BARE_OK.test(key);

// Dar a uma ação a tecla que já é de outra troca as duas: a outra fica com a tecla antiga desta.
export function assignHotkey(hotkeys: HotkeyMap, name: string, key: string): Record<string, string> {
  const old = hotkeys[name] ?? '';
  const same = (v: string) => !!key && v.toLowerCase() === key.toLowerCase();
  const swapped = Object.entries(hotkeys)
    .filter(([k, v]) => k !== name && same(v))
    // Configuração antiga pode repetir tecla: só a primeira herda a antiga, para não criar outra repetição.
    .map(([k], i) => [k, i === 0 && !same(old) && fitsAction(old) ? old : '']);
  return { ...Object.fromEntries(swapped), [name]: key };
}
