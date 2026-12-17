import { ChangeDetectionStrategy, Component, computed, inject, input, signal, type OnDestroy } from '@angular/core';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import type { AppConfig } from '../background/models';
import { isLayoutKey } from './key-label';
import { assignHotkey } from './hotkey-swap';

export type HotkeyName = keyof AppConfig['hotkeys'];

// Teclas que o próprio app manda ao jogo.
const RESERVED = new Set(['Ctrl+Alt+C', 'Ctrl+C', 'Ctrl+V', 'Ctrl+F', 'Ctrl+A']);
// Key names Electron's globalShortcut understands; dead keys, Ç, AltGraph and symbols (see isLayoutKey) would never fire.
const ELECTRON_KEY = /^([A-Z0-9]|F([1-9]|1\d|2[0-4])|Space|Tab|Capslock|NumLock|ScrollLock|Backspace|Delete|Insert|Enter|Up|Down|Left|Right|Home|End|PageUp|PageDown|Escape|PrintScreen|=|-)$/;
const keyOfCode = (code: string): string =>
  /^Key([A-Z])$/.exec(code)?.[1] ?? /^Digit(\d)$/.exec(code)?.[1] ?? ({ Equal: '=', Minus: '-' } as Record<string, string>)[code] ?? '';

@Component({
  selector: 'app-hotkey-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<input
    class="hk"
    [class.empty]="!value() && !waiting()"
    [class.waiting]="waiting()"
    readonly
    [value]="waiting() ? (refused() ? 'Use letra, número ou F1 a F12' : 'Aperte a tecla…') : value() || 'Sem tecla'"
    (focus)="setWaiting(true)"
    (blur)="setWaiting(false, $event)"
    (keydown)="capture($event)"
    title="Clique e aperte a tecla nova. Esc ou Backspace deixa sem tecla."
    [attr.aria-label]="label() || null"
  />`,
  styles: `
    :host {
      display: inline-block;
    }
    .hk {
      width: 200px;
      text-align: center;
      cursor: pointer;
      font-weight: 600;
    }
    .hk.empty {
      color: var(--malha);
      font-weight: 400;
    }
    .hk.waiting {
      border-color: var(--celeste);
      color: var(--celeste-claro);
      font-weight: 500;
    }
  `,
})
export class HotkeyFieldComponent implements OnDestroy {
  private cfg = inject(ConfigService);
  readonly name = input.required<HotkeyName>();
  readonly label = input('');
  protected readonly waiting = signal(false);
  // The last key pressed was a symbol: the field asks for a letter or number instead.
  protected readonly refused = signal(false);
  protected readonly value = computed(() => this.cfg.config().hotkeys[this.name()]);

  // Leaving the page while the field waits fires no blur.
  ngOnDestroy(): void {
    if (this.waiting()) bridge.env.keyCapture(false);
  }

  protected setWaiting(on: boolean, ev?: FocusEvent): void {
    // The window lost focus (hidden, alt-tab): drop the field so it does not refocus itself on return.
    if (!on && ev && !document.hasFocus()) (ev.target as HTMLElement | null)?.blur?.();
    this.waiting.set(on);
    this.refused.set(false);
    bridge.env.keyCapture(on);
  }

  protected capture(ev: KeyboardEvent): void {
    if (ev.key === 'Tab') return; // Tab / Shift+Tab move between fields (never captured)
    ev.preventDefault();
    if (ev.repeat) return;
    if (ev.key === 'Escape' || ev.key === 'Backspace' || ev.key === 'Delete') {
      this.cfg.patch('hotkeys', { [this.name()]: '' });
      (ev.target as HTMLElement | null)?.blur?.();
      return;
    }
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(ev.key)) {
      this.refused.set(false);
      return;
    }
    if (ev.key === 'CapsLock') return this.assign('Capslock', ev);
    let key = ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;
    // Shift or AltGr (Ctrl+Alt) turn a key into a symbol (Shift+1 = !, AltGr+Q = / on ABNT2): the key itself is what counts.
    if (key.length === 1 && isLayoutKey(key)) key = keyOfCode(ev.code) || key;
    if (/^Arrow/.test(key)) key = key.replace('Arrow', '');
    if (key === ' ') key = 'Space';
    const mods = [ev.ctrlKey && 'Ctrl', ev.altKey && 'Alt', ev.shiftKey && 'Shift'].filter(Boolean);
    const bare = /^(F\d{1,2}|PageUp|PageDown|Home|End|Insert)$/.test(key);
    const combo = [...mods, key].join('+');
    // Shift+letter would eat capitals in chat; the reserved ones are the keys the app itself sends to the game.
    const bad = (key.length === 1 && isLayoutKey(key)) || !ELECTRON_KEY.test(key) || (!mods.length && !bare) || (mods.length === 1 && mods[0] === 'Shift' && key.length === 1) || RESERVED.has(combo);
    this.refused.set(bad);
    if (!bad) this.assign(combo, ev);
  }

  private assign(key: string, ev: KeyboardEvent): void {
    this.cfg.patch('hotkeys', assignHotkey(this.cfg.config().hotkeys, this.name(), key) as AppConfig['hotkeys']);
    // Done: the field shows the new key instead of "press a key".
    (ev.target as HTMLElement | null)?.blur?.();
  }
}
