'use strict';
// Pure security rules (no Electron here, so the tests run them in plain Node).
const path = require('node:path');
const { fileURLToPath } = require('node:url');

// --- navigation ---------------------------------------------------------------------------------

// Development: the Angular dev server and the built files.
const DEV_NAV = /^(cdr:\/\/|file:\/\/|data:|https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/)/i;

// Installed app: only cdr:// and the built renderer folder; a local web server never gets the preload bridge.
function isAllowedNavigation(url, { packaged, rendererDir }) {
  if (!packaged) return DEV_NAV.test(String(url));
  let u;
  try {
    u = new URL(String(url));
  } catch {
    return false;
  }
  if (u.protocol === 'cdr:') return true;
  if (u.protocol !== 'file:' || !rendererDir) return false;
  let file;
  try {
    file = path.normalize(fileURLToPath(u));
  } catch {
    return false;
  }
  const root = path.normalize(rendererDir);
  return file === root || file.toLowerCase().startsWith((root + path.sep).toLowerCase());
}

// Test switches that loosen checks or fake data; a release build ignores them.
const TEST_ENV_RE = /^CDR_/;

function stripTestEnv(env) {
  for (const name of Object.keys(env)) if (TEST_ENV_RE.test(name)) delete env[name];
  return env;
}

// --- IPC senders ---------------------------------------------------------------------------------

// Channels only the main window uses: what changes the watch list comes from the app's own screen, never from an overlay.
const MAIN_WINDOW_ONLY = new Set(['monitor:importar', 'monitor:remover', 'monitor:mudar', 'monitor:mover', 'monitor:testar']);

// IPC only from the top frame of an app page (same rule as navigation); a few channels only from the main window.
function isTrustedSender({ channel, frameUrl, isTopFrame, isMainWindow }, rules) {
  if (!isTopFrame || !frameUrl) return false;
  if (!isAllowedNavigation(frameUrl, rules)) return false;
  if (MAIN_WINDOW_ONLY.has(channel) && !isMainWindow) return false;
  return true;
}

// --- outside links --------------------------------------------------------------------------------

// The only sites the app opens in the player's browser.
const OPEN_HOSTS = new Set(['www.pathofexile.com', 'br.pathofexile.com', 'poe.ninja', 'github.com']);

function isOpenableUrl(url) {
  try {
    const u = new URL(String(url));
    return u.protocol === 'https:' && OPEN_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

// --- config written by the page ------------------------------------------------------------------

const MAX_CONFIG_BYTES = 2 * 1024 * 1024;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// null refuses the whole config.
function sanitizeConfig(next) {
  if (!isObj(next)) return null;
  let size = 0;
  try {
    size = JSON.stringify(next).length;
  } catch {
    return null;
  }
  return size > MAX_CONFIG_BYTES ? null : { ...next };
}

// --- secrets in logs ----------------------------------------------------------------------------

const SECRET_COOKIES = 'POESESSID|cf_clearance|__cf_bm|_cfuvid|PHPSESSID';
const REDACTIONS = [
  // name=value inside a Cookie/Set-Cookie header or any string.
  [new RegExp(`\\b(${SECRET_COOKIES})(\\s*[=:]\\s*)(\\\\?["']?)[^;,\\s"'\\\\]+`, 'gi'), '$1$2$3[redacted]'],
  // JSON keys holding a cookie or token: "POESESSID":"...", "hideout_token":"...", "token":"...".
  [new RegExp(`(\\\\?"(?:${SECRET_COOKIES}|[a-z_]*token|cookie|authorization)\\\\?"\\s*:\\s*\\\\?")[^"\\\\]*`, 'gi'), '$1[redacted]'],
  // Raw headers.
  [/\b((?:set-)?cookie|authorization)(\s*:\s*)[^\r\n"]+/gi, '$1$2[redacted]'],
];

// The log may be sent to someone for help: it must never carry a session.
function redactSecrets(line) {
  let out = String(line);
  for (const [re, to] of REDACTIONS) out = out.replace(re, to);
  return out;
}

module.exports = { isAllowedNavigation, isTrustedSender, isOpenableUrl, MAIN_WINDOW_ONLY, sanitizeConfig, stripTestEnv, redactSecrets };
