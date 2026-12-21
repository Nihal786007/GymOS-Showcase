import {profileDirectory} from '../shared/profile.mjs';
import { app, BrowserWindow, dialog, ipcMain, shell, session } from 'electron';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pdfExportOptions, serviceEnvironment, trustedSender, whatsappUrl } from './security.mjs';
import { savePdfFile } from './pdf-file.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let mainWindow;
let backend;
let localOrigin;
let quitting = false;
const shutdownToken = randomBytes(32).toString('hex');
app.setAppUserModelId('com.mmbuilds.manager');
app.setName('GymOS Manager');
const workspaceId=app.commandLine.getSwitchValue('gym-profile')||process.env.GYMOS_PROFILE_ID||'';
app.setPath('userData', profileDirectory(path.join(process.env.APPDATA || app.getPath('appData'),'MM Builds Manager'),workspaceId));
const logFile = path.join(app.getPath('userData'), 'startup.log');
function log(message) {
  try {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1024 * 1024) fs.renameSync(logFile, logFile + '.previous');
    fs.appendFileSync(logFile, `${new Date().toISOString()} ${message}\n`);
  } catch {}
}
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); } });

function requireMainFrame(event) {
  if (!trustedSender(event, mainWindow?.webContents, localOrigin)) throw new Error('This desktop action is not allowed from this frame.');
}
ipcMain.handle('gymos:open-whatsapp', async (event, raw) => {
  requireMainFrame(event);
  await shell.openExternal(whatsappUrl(raw));
  return true;
});
ipcMain.handle('gymos:quit', event => { requireMainFrame(event); app.quit(); return true; });

let pdfExportInProgress = false;
ipcMain.handle('gymos:save-pdf', async (event, kind, label) => {
  requireMainFrame(event);
  const { filename, landscape } = pdfExportOptions(kind, label);
  if (pdfExportInProgress) throw new Error('A PDF export is already open.');
  pdfExportInProgress = true;
  try {
    const window = BrowserWindow.fromWebContents(event.sender);
    const pdf = await event.sender.printToPDF({ pageSize: 'A4', landscape, margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 } });
    const result = await dialog.showSaveDialog(window, {
      title: 'Save GymOS PDF',
      defaultPath: path.join(app.getPath('documents'), filename),
      filters: [{ name: 'PDF document', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) return 'cancelled';
    if (path.extname(result.filePath).toLowerCase() !== '.pdf') return 'invalid-extension';
    await savePdfFile(result.filePath,pdf);
    return 'saved';
  } finally {
    pdfExportInProgress = false;
  }
});

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', event => event.preventDefault());
  contents.setWindowOpenHandler(()=>({action:'deny'}));
  contents.on('will-navigate', (event, raw) => {
    try { if (new URL(raw).origin !== localOrigin) event.preventDefault(); } catch { event.preventDefault(); }
  });
});

async function stopBackend() {
  if (!backend || backend.exitCode !== null) return;
  const exit = once(backend, 'exit', { signal: AbortSignal.timeout(4000) }).catch(() => undefined);
  try {
    await fetch(`${localOrigin}/api/electron-shutdown`, { method: 'POST', headers: { 'x-gymos-shutdown-token': shutdownToken }, signal: AbortSignal.timeout(2500) });
  } catch {}
  await exit;
  if (backend.exitCode === null) backend.kill();
}
app.on('before-quit', event => {
  if (!quitting && backend && backend.exitCode === null) {
    event.preventDefault();
    quitting = true;
    void stopBackend().finally(() => app.quit());
  }
});

async function startBackend() {
  const runtime = app.isPackaged ? path.join(process.resourcesPath, 'runtime') : path.resolve(here, '../build/server-runtime');
  const ui = app.isPackaged ? path.join(process.resourcesPath, 'ui') : path.resolve(here, '../dist');
  const executable = path.join(runtime, 'node.exe');
  const entry = path.join(runtime, 'server.cjs');
  for (const required of [executable, entry, path.join(ui, 'index.html')]) if (!fs.existsSync(required)) throw new Error('Application files are incomplete. Reinstall using the approved installer. Saved records are separate from the app.');
  const requestedPort = process.env.GYMOS_TEST_PORT ? Number(process.env.GYMOS_TEST_PORT) : 0;
  if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) throw new Error('Invalid local test port.');
  backend = spawn(executable, [entry], {
    cwd: runtime, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: serviceEnvironment(process.env, {
      GYMOS_APP_VERSION:app.getVersion(),API_PORT: String(requestedPort), NODE_ENV: 'production', NODE_PATH: path.join(runtime, 'modules'),
      GYMOS_ELECTRON: '1', GYMOS_ELECTRON_MAIN: '0', GYMOS_SHUTDOWN_TOKEN: shutdownToken,
      GYMOS_DB_PATH: path.join(app.getPath('userData'), 'gymos.sqlite'), GYMOS_DIST_DIR: ui,
    }),
  });
  backend.stderr.on('data', chunk => log(chunk.toString()));
  await new Promise((resolve, reject) => {
    let buffered = '';
    const timer = setTimeout(() => fail(new Error('The local database service did not start. See startup.log in the data folder.')), 15000);
    const fail = error => { clearTimeout(timer); reject(error); };
    backend.once('error', fail);
    backend.once('exit', code => fail(new Error(`The local service stopped during startup (exit ${code}). See startup.log.`)));
    backend.stdout.on('data', chunk => {
      buffered += chunk.toString();
      const lines = buffered.split('\n'); buffered = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('GYMOS_READY ')) { log(line); continue; }
        try {
          const { port } = JSON.parse(line.slice(12));
          if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid service startup response.');
          localOrigin = `http://127.0.0.1:${port}`;
          clearTimeout(timer); resolve();
        } catch (error) { fail(error); }
      }
    });
  });
  backend.on('exit', code => {
    if (!quitting && mainWindow) {
      log(`Service exited unexpectedly: ${code}`);
      dialog.showErrorBox('GymOS Manager stopped', 'The local database service stopped. Close and reopen the app. Your committed records remain in the data folder.');
      app.quit();
    }
  });
}

// Finish evaluating the ESM entry before waiting for Electron's ready event.
// A top-level await here can keep startup waiting on its own module evaluation.
app.whenReady().then(async () => {
  log(`Opening version ${app.getVersion()}`);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  await startBackend();
  mainWindow = new BrowserWindow({
    width: 1440, height: 940, minWidth: 980, minHeight: 680, backgroundColor: '#0b0e0c', autoHideMenuBar: true,
    webPreferences: { preload: path.join(here, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false, allowRunningInsecureContent: false },
  });
  mainWindow.on('closed', () => { mainWindow = undefined; app.quit(); });
  await mainWindow.loadURL(localOrigin);
  log('Application window opened.');
}).catch(error => {
  log(`Startup failed: ${error?.stack || error}`);
  dialog.showErrorBox('GymOS Manager could not open', error instanceof Error ? error.message : 'Close and reopen the application.');
  app.quit();
});
