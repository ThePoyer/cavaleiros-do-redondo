// Regras puras de segurança (main/src/app/security.cjs) e o que o app promete nunca fazer, conferido no código.
// Uso: node --no-warnings scripts/test-security.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const sec = require('../main/src/app/security.cjs');
const raiz = path.resolve(import.meta.dirname, '..');
const rendererDir = 'C:\\App\\resources\\app.asar\\dist\\poe2-round-radar\\browser';
const release = { packaged: true, rendererDir };

let erros = 0;
let feitos = 0;
function teste(nome, fn) {
  feitos++;
  try {
    fn();
  } catch (err) {
    erros++;
    console.log(`ERRO: ${nome}\n  ${String(err?.message || err).split('\n').slice(0, 3).join('\n  ')}`);
  }
}

teste('empacotado: só as páginas do app', () => {
  assert.equal(sec.isAllowedNavigation('cdr://price/index.html#/price', release), true);
  assert.equal(sec.isAllowedNavigation('file:///C:/App/resources/app.asar/dist/poe2-round-radar/browser/index.html', release), true);
  for (const u of ['file:///C:/Windows/win.ini', 'file:///C:/App/resources/app.asar/dist/poe2-round-radar/browser-mau/x.html', 'http://localhost:4300/', 'data:text/html,x', 'https://www.pathofexile.com/', 'javascript:alert(1)', '']) assert.equal(sec.isAllowedNavigation(u, release), false, u);
});

teste('empacotado: nenhuma chave de teste sobrevive', () => {
  assert.deepEqual(sec.stripTestEnv({ CDR_DADOS: 'x', CDR_RETRATO_DIR: 'y', CDR_QUALQUER: 'z', PATH: 'p' }), { PATH: 'p' });
});

teste('canal só responde a página do app, no quadro principal', () => {
  const ok = { channel: 'price:search', frameUrl: 'cdr://price/index.html', isTopFrame: true, isMainWindow: false };
  assert.equal(sec.isTrustedSender(ok, release), true);
  for (const x of [{ isTopFrame: false }, { frameUrl: 'https://evil.example/' }, { frameUrl: '' }]) assert.equal(sec.isTrustedSender({ ...ok, ...x }, release), false);
});

teste('a lista do monitor só muda pela janela principal', () => {
  for (const channel of ['monitor:importar', 'monitor:remover', 'monitor:mudar']) {
    const base = { channel, frameUrl: 'cdr://monitor/index.html', isTopFrame: true };
    assert.equal(sec.isTrustedSender({ ...base, isMainWindow: false }, release), false, channel);
    assert.equal(sec.isTrustedSender({ ...base, isMainWindow: true }, release), true, channel);
  }
});

teste('no navegador dele só abre endereço da lista', () => {
  for (const u of ['https://www.pathofexile.com/trade2/search/poe2/X', 'https://br.pathofexile.com/trade2', 'https://github.com/zahduk/guia-do-exilado']) assert.equal(sec.isOpenableUrl(u), true, u);
  for (const u of ['http://www.pathofexile.com/', 'https://www.pathofexile.com.evil.io/', 'https://evil.io/?x=www.pathofexile.com', 'file:///C:/Windows/System32/calc.exe', 'steam://run/1', 'ms-settings:', 'x', null]) assert.equal(sec.isOpenableUrl(u), false, String(u));
});

teste('configuração que não é objeto, ou enorme, é recusada', () => {
  for (const x of [null, 1, 'x', [], { a: 'x'.repeat(3 * 1024 * 1024) }]) assert.equal(sec.sanitizeConfig(x), null);
  const c = { hotkeys: { a: 'F2' } };
  assert.deepEqual(sec.sanitizeConfig(c), c);
});

teste('registro nunca guarda cookie nem token', () => {
  const l = sec.redactSecrets('Cookie: POESESSID=abcdef0123; cf_clearance=zzz {"POESESSID":"segredo","hideout_token":"tok123"} authorization: Bearer xyz');
  for (const s of ['abcdef0123', 'zzz', 'segredo', 'tok123', 'xyz']) assert.ok(!l.includes(s), s);
  assert.equal(sec.redactSecrets('preço: pedido {"ms":120}'), 'preço: pedido {"ms":120}');
});

// --- promessas conferidas no código -------------------------------------------------------------------

const arquivos = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? arquivos(path.join(dir, e.name)) : /\.cjs$/.test(e.name) ? [path.join(dir, e.name)] : []));
const semComentario = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
const codigo = arquivos(path.join(raiz, 'main', 'src')).map((f) => [path.relative(raiz, f).replaceAll('\\', '/'), semComentario(fs.readFileSync(f, 'utf8'))]);
const quemUsa = (re) => codigo.filter(([, s]) => re.test(s)).map(([f]) => f);

teste('não lê memória nem injeta', () => {
  assert.deepEqual(quemUsa(/ReadProcessMemory|WriteProcessMemory|CreateRemoteThread|VirtualAllocEx|SetWindowsHookEx/), []);
});

teste('a tela só é lida pelas teclas do templo, do ritual e das moedas, uma vez por tecla, e a imagem não sai da memória', () => {
  assert.deepEqual(quemUsa(/BitBlt|PrintWindow|desktopCapturer|getDisplayMedia/), ['main/src/windowing/foto-do-jogo.cjs']);
  const quemFotografa = ['main/src/precos/precos-janela.cjs', 'main/src/templo/templo-janela.cjs'];
  assert.deepEqual(quemUsa(/fotoDoJogo/).sort(), [...quemFotografa, 'main/src/windowing/foto-do-jogo.cjs']);
  for (const f of quemFotografa) assert.equal([...codigo.find(([g]) => g === f)[1].matchAll(/fotoDoJogo\(\)/g)].length, 1, f + ': uma foto por tecla');
  for (const [f, s] of codigo.filter(([f]) => /foto-do-jogo|templo-janela|\/precos\//.test(f))) assert.ok(!/node:fs|toPNG|toJPEG|toDataURL|fetch\(|sendCtrlTap|keybd/.test(s), f + ': guarda, envia ou manda tecla');
  for (const t of [/templo\.tecla\(/, /precos\.tecla\(/]) assert.deepEqual(quemUsa(t), ['main/src/shortcuts/hotkeys.cjs']);
});

teste('não entra na conta: sem login, sem viagem, sem mensagem, sem socket ao vivo', () => {
  assert.deepEqual(quemUsa(/\/login|trade2\/whisper|trade2\/live|new WebSocket|hideout_token|sendChat/), []);
});

teste('só fala com o site de trade e com o poe.ninja', () => {
  const hosts = new Set(codigo.flatMap(([, s]) => [...s.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)].map((m) => m[1].toLowerCase())));
  assert.deepEqual([...hosts].filter((h) => !['www.pathofexile.com', 'br.pathofexile.com', 'web.poecdn.com', 'poe.ninja'].includes(h) && !h.endsWith('pathofexile.com')), []);
});

teste('tecla mandada ao jogo: só em win32.cjs, e só copiar e colar', () => {
  assert.deepEqual(quemUsa(/keybd_event|SendInput/), ['main/src/app/win32.cjs']);
  const w = codigo.find(([f]) => f.endsWith('win32.cjs'))[1];
  assert.ok(!/VK_RETURN/.test(w), 'Enter mandaria mensagem no chat');
  assert.deepEqual(quemUsa(/sendCtrlTap\(0x/), ['main/src/windowing/regex-menu.cjs']);
  assert.deepEqual([...codigo.find(([f]) => f.endsWith('regex-menu.cjs'))[1].matchAll(/sendCtrlTap\((0x\w+)\)/g)].map((m) => m[1]), ['0x46', '0x56'], 'Ctrl+F e Ctrl+V');
});

teste('o monitor não manda tecla nem lê a área de transferência', () => {
  for (const [f, s] of codigo.filter(([f]) => f.includes('/monitor'))) assert.ok(!/sendCtrlTap|copyItem|keybd|clipboard\.read/.test(s), f);
});

console.log(`segurança: ${feitos - erros} de ${feitos} testes passaram.`);
if (erros) process.exit(1);
