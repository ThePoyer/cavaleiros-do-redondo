'use strict';
// As figuras, os dígitos e as abas do baú, carregados na primeira vez que a tecla é usada.
const { preparar } = require('./comparar.cjs');
const { prepararUniques } = require('./uniques.cjs');

let pronto = null;

function carregar() {
  if (pronto) return pronto;
  const moldes = preparar(require('./moldes.json').moldes);
  pronto = { moldes, porId: new Map(moldes.flatMap((m) => m.itens.map((i) => [i[1], m]))), digitos: require('./digitos.json'), digitosTributo: require('./digitos-tributo.json'), abas: require('./abas.json') };
  // Só o ritual usa: carrega quando ele pedir.
  let uniques = null;
  Object.defineProperty(pronto, 'uniques', { get: () => (uniques ??= prepararUniques(require('./uniques.json'), require('./cantos.json'))) });
  return pronto;
}

module.exports = { carregar };
