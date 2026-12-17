'use strict';
const { app, Menu, nativeImage, Tray } = require('electron');
const path = require('node:path');
const shared = require('../app/shared.cjs');
const { APP_NAME, RENDERER_DIR } = require('../app/constants.cjs');
const mainWindow = require('./main-window.cjs');

let tray = null;

function createTray({ onToggleMonitor }) {
  let img = nativeImage.createFromPath(path.join(RENDERER_DIR, 'bandeja.png'));
  if (!img.isEmpty()) img = img.resize({ width: 16, height: 16, quality: 'best' });
  tray = new Tray(img);
  tray.setToolTip(APP_NAME);
  tray.on('click', () => {
    if (shared.mainWin?.isVisible() && !shared.mainWin.isMinimized()) mainWindow.hideMain();
    else mainWindow.showMain();
  });
  updateTray({ ligado: true, buscas: 0, aoTrocar: onToggleMonitor });
}

let last = '';
let toggle = () => {};

function updateTray({ ligado, buscas, aoTrocar }) {
  if (aoTrocar) toggle = aoTrocar;
  const key = `${ligado}|${buscas}`;
  if (!tray || key === last) return;
  last = key;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Abrir o ${APP_NAME}`, click: () => mainWindow.showMain() },
      { label: ligado ? 'Pausar o monitor' : 'Continuar o monitor', enabled: buscas > 0, click: () => toggle() },
      { type: 'separator' },
      {
        label: 'Sair',
        click: () => {
          shared.quitting = true;
          app.quit();
        },
      },
    ]),
  );
}

Object.assign(exports, { createTray, updateTray });
