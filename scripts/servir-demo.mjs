// Abre as telas compiladas num navegador comum, com os dados de exemplo de `.teste/demo/` (fora do git).
//   node scripts/servir-demo.mjs [porta]     http://localhost:4390/#/price?demo=amulet
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const raiz = path.resolve(import.meta.dirname, '..');
const telas = path.join(raiz, 'dist', 'cavaleiros-do-redondo', 'browser');
const demo = path.join(raiz, '.teste', 'demo');
const porta = Number(process.argv[2]) || 4390;
const TIPO = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff' };

http
  .createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const [base, resto] = rel.startsWith('demo/') ? [demo, rel.slice(5)] : [telas, rel];
    const arq = path.normalize(path.join(base, resto));
    if (!arq.startsWith(base) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) return void res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': TIPO[path.extname(arq)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(arq).pipe(res);
  })
  .listen(porta, '127.0.0.1', () => console.log(`telas em http://localhost:${porta}/#/monitor`));
