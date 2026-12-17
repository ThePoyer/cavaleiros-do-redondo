'use strict';
// Diz se o mouse está perto de uma janela que não recebe o mouse. O quadro do monitor deixa o clique passar, então a página
// dele nunca vê mouseenter: a posição do cursor é lida aqui.
const { screen } = require('electron');

const TICK_MS = 60;
/** Em px de tela 1080p: cobre o campo que começa debaixo do quadro e termina fora dele. */
const MARGEM = 110;
/** Tempo longe antes de voltar: passar rente à borda não pisca. */
const VOLTA_MS = 350;

function dentro(p, b, margem) {
  return p.x >= b.x - margem && p.x < b.x + b.width + margem && p.y >= b.y - margem && p.y < b.y + b.height + margem;
}

/** Entra na hora, sai só depois de `VOLTA_MS` seguidos longe. `aoMudar` só é chamado quando o valor muda. */
function vigiarMouse({ getWin, escala = () => 1, aoMudar }) {
  let timer = null;
  let perto = false;
  let longeDesde = 0;

  function mudar(v) {
    longeDesde = 0;
    if (v === perto) return;
    perto = v;
    aoMudar(v);
  }

  function olhar() {
    const win = getWin();
    if (!win || win.isDestroyed()) return parar();
    if (dentro(screen.getCursorScreenPoint(), win.getBounds(), MARGEM * escala())) return mudar(true);
    if (!perto) return;
    if (!longeDesde) longeDesde = Date.now();
    else if (Date.now() - longeDesde >= VOLTA_MS) mudar(false);
  }

  function comecar() {
    if (timer) return;
    timer = setInterval(olhar, TICK_MS);
    olhar();
  }

  function parar() {
    clearInterval(timer);
    timer = null;
    mudar(false);
  }

  return { comecar, parar };
}

Object.assign(exports, { vigiarMouse, MARGEM, VOLTA_MS, TICK_MS });
