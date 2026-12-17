// Abre o app direto da pasta, sem empacotar. O VS Code põe ELECTRON_RUN_AS_NODE=1 no ambiente, e com ela o Electron sobe
// como Node puro: por isso a variável sai antes.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const raiz = path.resolve(import.meta.dirname, '..');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const filho = spawn(createRequire(import.meta.url)('electron'), [raiz, ...process.argv.slice(2)], { env, stdio: 'inherit' });
filho.on('exit', (codigo) => process.exit(codigo ?? 0));
