const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const { fork } = require('child_process');
const os = require('os');
const crypto = require('crypto');
const fs = require('fs');

let mainWindow;
let splashWindow;
let backendProcess;
const BACKEND_PORT = 3847;

// Generate a stable HWID based on machine characteristics
function getHWID() {
  const networkInterfaces = os.networkInterfaces();
  const cpus = os.cpus();
  
  let hwString = '';
  
  // Use first non-internal MAC address
  for (const iface of Object.values(networkInterfaces)) {
    for (const details of iface) {
      if (!details.internal && details.mac && details.mac !== '00:00:00:00:00:00') {
        hwString += details.mac;
        break;
      }
    }
    if (hwString) break;
  }
  
  // Add CPU model
  if (cpus && cpus.length > 0) {
    hwString += cpus[0].model;
  }
  
  // Add hostname
  hwString += os.hostname();
  
  // Hash it
  return crypto.createHash('sha256').update(hwString).digest('hex');
}

function startBackend() {
  return new Promise((resolve, reject) => {
    const serverPath = path.join(__dirname, 'src', 'backend', 'server.js');
    
    // Check if server file exists
    if (!fs.existsSync(serverPath)) {
      reject(new Error('Backend server file not found'));
      return;
    }

    // Pass the absolute data directory from main process so server.js
    // never has to guess paths via __dirname inside a forked process.
    const dataDir = path.join(__dirname, 'data');

    backendProcess = fork(serverPath, [], {
      env: { ...process.env, PORT: BACKEND_PORT, SL_DATA_DIR: dataDir },
      silent: true
    });

    backendProcess.on('message', (msg) => {
      if (msg === 'ready') {
        resolve();
      }
    });

    backendProcess.on('error', (err) => {
      reject(err);
    });

    backendProcess.stderr?.on('data', (data) => {
      console.error('Backend error:', data.toString());
    });

    // Timeout after 10 seconds
    setTimeout(() => resolve(), 3000);
  });
}

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 500,
    height: 300,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  splashWindow.loadFile(path.join(__dirname, 'src', 'frontend', 'splash.html'));
  splashWindow.center();
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    transparent: false,
    resizable: true,
    show: false,
    backgroundColor: '#0a0a0f',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'src', 'frontend', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
    }
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers
ipcMain.handle('get-hwid', () => {
  return getHWID();
});

ipcMain.handle('get-backend-port', () => {
  return BACKEND_PORT;
});

ipcMain.handle('window-minimize', () => {
  mainWindow?.minimize();
});

ipcMain.handle('window-maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
});

ipcMain.handle('window-close', () => {
  app.quit();
});

ipcMain.handle('open-external', (event, url) => {
  shell.openExternal(url);
});

app.whenReady().then(async () => {
  createSplashWindow();
  
  try {
    await startBackend();
  } catch (err) {
    console.error('Failed to start backend:', err);
  }
  
  // Small delay for splash visual effect
  setTimeout(() => {
    createMainWindow();
  }, 2000);
});

app.on('window-all-closed', () => {
  if (backendProcess) {
    backendProcess.kill();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createMainWindow();
  }
});

app.on('before-quit', () => {
  if (backendProcess) {
    backendProcess.kill();
  }
});
