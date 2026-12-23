'use strict';
// O app trocou de nome, e com ele a pasta de dados. Na primeira abertura com o nome novo, copia da antiga as teclas, as buscas, os regex e
// os ajustes. A pasta antiga fica como está: dá para voltar à versão anterior.
const fs = require('node:fs');
const path = require('node:path');

const NOME_ANTIGO = 'Cavaleiros do Redondo';
// O castigo do site de trade vem junto: ele é do endereço de internet, não do nome do app.
const ARQUIVOS = ['config.json', 'config.bak.json', 'monitor.json', 'monitor.bak.json', 'trade-block.json'];

/** Devolve quantos arquivos trouxe. Pasta nova que já tem configuração não é tocada. */
function trazerDados(appData, nova) {
  const antiga = path.join(appData, NOME_ANTIGO);
  if (path.resolve(antiga) === path.resolve(nova) || fs.existsSync(path.join(nova, 'config.json')) || !fs.existsSync(path.join(antiga, 'config.json'))) return 0;
  fs.mkdirSync(nova, { recursive: true });
  let quantos = 0;
  for (const nome of ARQUIVOS) {
    try {
      fs.copyFileSync(path.join(antiga, nome), path.join(nova, nome), fs.constants.COPYFILE_EXCL);
      quantos++;
    } catch {
      /* não existe lá, ou já existe aqui */
    }
  }
  return quantos;
}

module.exports = { trazerDados, NOME_ANTIGO };
