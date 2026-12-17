// Trocar uma tecla nunca deixa duas ações com a mesma. Uso: node --no-warnings scripts/test-hotkey-swap.mjs
import assert from 'node:assert/strict';
import { assignHotkey } from '../renderer/src/web/ui/hotkey-swap.ts';

const base = { priceCheck: 'F2', regexMenu: 'F6', openApp: 'F9' };
const aplicar = (nome, tecla, de = base) => ({ ...de, ...assignHotkey(de, nome, tecla) });

assert.deepEqual(aplicar('priceCheck', 'F4'), { priceCheck: 'F4', regexMenu: 'F6', openApp: 'F9' }, 'tecla livre');
assert.deepEqual(aplicar('priceCheck', 'F6'), { priceCheck: 'F6', regexMenu: 'F2', openApp: 'F9' }, 'tecla de outra ação: trocam');
assert.deepEqual(aplicar('priceCheck', 'f9'), { priceCheck: 'f9', regexMenu: 'F6', openApp: 'F2' }, 'maiúscula não importa');
assert.deepEqual(aplicar('priceCheck', ''), { priceCheck: '', regexMenu: 'F6', openApp: 'F9' }, 'ficar sem tecla não mexe nas outras');
assert.deepEqual(aplicar('priceCheck', 'F6', { ...base, priceCheck: '' }), { priceCheck: 'F6', regexMenu: '', openApp: 'F9' }, 'quem perde a tecla e não ganha outra fica vazio');
assert.deepEqual(aplicar('openApp', 'F6', { priceCheck: 'F6', regexMenu: 'F6', openApp: 'F9' }), { priceCheck: 'F9', regexMenu: '', openApp: 'F6' }, 'repetição antiga não vira outra repetição');
console.log('teclas: ok');
