const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const ffmpegStatic = require('ffmpeg-static');

const isDev = !app.isPackaged;
let mainWindow;

function createWindow() {
  // 1. CREATE WINDOW ONLY AFTER READY
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 800,
    title: "Tranquility", // Sets the window title
    icon: path.join(__dirname, '../icon.ico'), // Taskbar icon
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // 2. FORCE TITLE (Prevents frontend from overriding it)
  mainWindow.on('page-title-updated', (e) => e.preventDefault());

  // 3. LOAD CONTENT
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    // Relative path to the compiled React build
    mainWindow.loadFile(path.join(__dirname, '../frontend/dist/index.html'));
  }
}
console.log(path.join(__dirname, '../icon.ico'));
// FIX: Ensure the window creation is inside the ready lifecycle
app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// --- PATH HELPERS ---
const getPythonPath = () => {
  return isDev 
    ? path.join(__dirname, '../venv/Scripts/python.exe')
    : path.join(process.resourcesPath, 'venv/Scripts/python.exe');
};

const getScriptPath = () => {
  return isDev 
    ? path.join(__dirname, '../python/processor.py')
    : path.join(process.resourcesPath, 'python/processor.py');
};

const getFfmpegPath = () => {
  return ffmpegStatic.replace('app.asar', 'app.asar.unpacked');
};

// --- IPC HANDLERS ---
ipcMain.handle('select-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('scan-maps', async (event, songsPath) => {
  try {
    const folders = fs.readdirSync(songsPath);
    return folders.map(folder => {
      const fullPath = path.join(songsPath, folder);
      if (fs.lstatSync(fullPath).isDirectory()) {
        const files = fs.readdirSync(fullPath);
        const audioFile = files.find(f => f.endsWith('.mp3'));
        return {
          folderName: folder,
          fullPath: fullPath,
          audioPath: audioFile ? path.join(fullPath, audioFile) : null,
          isModified: audioFile ? files.includes(audioFile + '.bak') : false
        };
      }
      return null;
    }).filter(item => item && item.audioPath);
  } catch (error) { return []; }
});

ipcMain.handle('process-audio', async (event, audioPath) => {
  const cachedInstrumental = audioPath.replace('.mp3', '.instrumental.wav');
  if (fs.existsSync(cachedInstrumental)) return cachedInstrumental;

  return new Promise((resolve, reject) => {
    const outputDir = path.join(app.getPath('temp'), 'osu-vocal-remover');
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

    const pythonProcess = spawn(getPythonPath(), [getScriptPath(), audioPath, outputDir], {
      env: { ...process.env, FFMPEG_PATH: getFfmpegPath() }
    });

    let resultPath = '';
    pythonProcess.stderr.on('data', (data) => {
      const msg = data.toString();
      const match = msg.match(/(\d+)%/);
      if (match) mainWindow.webContents.send('ai-progress', parseInt(match[1]));
    });

    pythonProcess.stdout.on('data', (data) => {
      const msg = data.toString();
      if (msg.includes('SUCCESS|')) resultPath = msg.split('|')[1].trim();
    });

    pythonProcess.on('close', (code) => {
      if (code === 0 && resultPath) {
        fs.copyFileSync(resultPath, cachedInstrumental);
        resolve(cachedInstrumental);
      } else {
        reject(new Error(`AI Process failed (Code ${code})`));
      }
    });
  });
});

ipcMain.handle('swap-audio', async (event, originalPath, instrumentalPath) => {
  try {
    const backupPath = originalPath + '.bak';
    if (!fs.existsSync(backupPath)) fs.copyFileSync(originalPath, backupPath);
    try {
      fs.copyFileSync(instrumentalPath, originalPath);
    } catch (writeErr) {
      if (writeErr.code === 'EBUSY' || writeErr.code === 'EPERM') {
        throw new Error("File is locked by osu! Please change the song in-game first.");
      }
      throw writeErr;
    }
    return true;
  } catch (err) { throw err; }
});

ipcMain.handle('restore-audio', async (event, originalPath) => {
  try {
    const backupPath = originalPath + '.bak';
    if (fs.existsSync(backupPath)) {
      try {
        fs.copyFileSync(backupPath, originalPath);
      } catch (writeErr) {
        if (writeErr.code === 'EBUSY' || writeErr.code === 'EPERM') {
          throw new Error("File is locked by osu! Please change the song in-game first.");
        }
        throw writeErr;
      }
      fs.unlinkSync(backupPath); 
      return true;
    }
    return false;
  } catch (err) { throw err; }
});