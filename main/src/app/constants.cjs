'use strict';
const path = require('node:path');
const { app } = require('electron');

const APP_NAME = 'Cavaleiros do Redondo';

// The installed app never loads its windows from another address.
const DEV_URL = app.isPackaged ? '' : process.env.ELECTRON_DEV_URL || '';

const PRELOAD = path.join(__dirname, '..', 'preload.cjs');
const RENDERER_DIR = path.join(__dirname, '..', '..', '..', 'dist', 'cavaleiros-do-redondo', 'browser');

// Windows timers tick in ~15.6 ms steps: 16 ms becomes ~31 ms, 8 ms gives ~60 fps.
const DRAG_MS = 8;

module.exports = { APP_NAME, DEV_URL, PRELOAD, RENDERER_DIR, DRAG_MS };
