const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const os = require('node:os');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegStatic = require('ffmpeg-static');
const ffprobeStatic = require('ffprobe-static');
const fsExtra = require('fs-extra');

ffmpeg.setFfmpegPath(ffmpegStatic);
ffmpeg.setFfprobePath(ffprobeStatic.path || ffprobeStatic);

let mainWindow;

const getFrontendDist = () => {
  if (process.env.FRONTEND_DIST) {
    return path.resolve(__dirname, process.env.FRONTEND_DIST);
  }
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'frontend');
  }
  return path.resolve(__dirname, '..', '..', 'frontend', 'dist');
};

const exportsDir = () => {
  const base = app.getPath('documents');
  const target = path.join(base, 'AudioEditor', 'exports');
  fsExtra.ensureDirSync(target);
  return target;
};

const isDev = () => Boolean(process.env.FRONTEND_URL);

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1024,
    minHeight: 720,
    show: true,
    backgroundColor: '#111826',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false,
    },
  });

  // Log any errors
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.error('Failed to load:', errorCode, errorDescription, validatedURL);
    mainWindow.webContents.executeJavaScript(`
      document.body.innerHTML = '<div style="padding: 20px; color: white; font-family: monospace;">
        <h1>Failed to load</h1>
        <p>Error: ${errorCode} - ${errorDescription}</p>
        <p>URL: ${validatedURL}</p>
        <p>Make sure the Vite dev server is running on http://localhost:5173</p>
      </div>';
    `);
  });

  mainWindow.webContents.on('console-message', (event, level, message) => {
    console.log(`[Console ${level}]:`, message);
  });

  if (isDev()) {
    const devUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    console.log('Loading dev URL:', devUrl);
    try {
      await mainWindow.loadURL(devUrl);
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    } catch (error) {
      console.error('Error loading URL:', error);
    }
  } else {
    const indexPath = path.join(getFrontendDist(), 'index.html');
    await mainWindow.loadFile(indexPath);
  }
}

const pickAudioFile = async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select audio file',
    properties: ['openFile'],
    filters: [
      { name: 'Audio', extensions: ['wav', 'mp3', 'aac', 'm4a', 'flac', 'ogg'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });

  if (result.canceled || !result.filePaths.length) {
    return null;
  }

  const filePath = result.filePaths[0];
  const stats = fs.statSync(filePath);

  return {
    path: filePath,
    name: path.basename(filePath),
    size: stats.size,
  };
};

const probeMetadata = (filePath) =>
  new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        reject(err);
        return;
      }

      const stream = metadata.streams.find((s) => s.codec_type === 'audio') || {};
      resolve({
        duration: metadata.format.duration,
        bitrate: metadata.format.bit_rate,
        format: metadata.format.format_long_name,
        sampleRate: stream.sample_rate,
        channels: stream.channels,
        codec: stream.codec_name,
      });
    });
  });

const sanitizeNumber = (value, fallback = 0) => {
  if (typeof value !== 'number') return fallback;
  if (Number.isNaN(value)) return fallback;
  return value;
};

const processAudio = async ({
  filePath,
  format = 'wav',
  startTime = 0,
  endTime,
  fadeIn = 0,
  fadeOut = 0,
  foregroundVolume = 1,
  backgroundVolume = 0.3,
  backgroundPath,
  preview = false,
}) => {
  const fileBase = path.parse(filePath).name;
  const outName = `${fileBase}-${Date.now()}${preview ? '-preview' : ''}.${format}`;
  const outputFolder = preview ? path.join(os.tmpdir(), 'audioeditor-previews') : exportsDir();
  fsExtra.ensureDirSync(outputFolder);
  const outputPath = path.join(outputFolder, outName);
  const command = ffmpeg(filePath);
  if (backgroundPath) {
    command.input(backgroundPath);
  }

  const metadata = await probeMetadata(filePath);
  const sampleRate = Number(metadata?.sampleRate) || 44100;
  const clipDuration = (() => {
    if (endTime && endTime > startTime) return endTime - startTime;
    const duration = Number(metadata?.duration);
    if (Number.isFinite(duration)) {
      return Math.max(duration - (startTime || 0), 0);
    }
    return null;
  })();

  const mainFilters = [];
  const normalizedStart = sanitizeNumber(startTime, 0);
  const normalizedEnd = typeof endTime === 'number' && endTime > normalizedStart ? endTime : null;

  if (normalizedStart || normalizedEnd) {
    const trimParts = [`start=${Math.max(normalizedStart, 0)}`];
    if (normalizedEnd) {
      trimParts.push(`end=${normalizedEnd}`);
    }
    mainFilters.push(`atrim=${trimParts.join(':')}`);
    mainFilters.push('asetpts=PTS-STARTPTS');
  }

  if (fadeIn > 0) {
    mainFilters.push(`afade=t=in:st=0:d=${fadeIn}`);
  }
  if (fadeOut > 0 && clipDuration) {
    const fadeOutStart = Math.max(clipDuration - fadeOut, 0);
    mainFilters.push(`afade=t=out:st=${fadeOutStart}:d=${fadeOut}`);
  }

  if (foregroundVolume && foregroundVolume !== 1) {
    mainFilters.push(`volume=${foregroundVolume}`);
  }

  const filterGraph = [];
  let mainOutputLabel = '0:a';
  if (mainFilters.length) {
    filterGraph.push({
      filter: mainFilters.join(','),
      inputs: mainOutputLabel,
      outputs: 'main_processed',
    });
    mainOutputLabel = 'main_processed';
  }

  let finalOutputLabel = mainOutputLabel;

  if (backgroundPath) {
    const bgFilters = [];
    if (normalizedStart || normalizedEnd) {
      const trimParts = [`start=${Math.max(normalizedStart, 0)}`];
      if (normalizedEnd) {
        trimParts.push(`end=${normalizedEnd}`);
      }
      bgFilters.push(`atrim=${trimParts.join(':')}`);
      bgFilters.push('asetpts=PTS-STARTPTS');
    }

    if (backgroundVolume && backgroundVolume !== 1) {
      bgFilters.push(`volume=${backgroundVolume}`);
    }

    let backgroundOutputLabel = '1:a';
    if (bgFilters.length) {
      filterGraph.push({
        filter: bgFilters.join(','),
        inputs: backgroundOutputLabel,
        outputs: 'bg_processed',
      });
      backgroundOutputLabel = 'bg_processed';
    }

    const mixFilter = {
      filter: `amix=inputs=2:normalize=0:dropout_transition=0`,
      inputs: [mainOutputLabel, backgroundOutputLabel],
      outputs: 'mix_out',
    };

    filterGraph.push(mixFilter);
    finalOutputLabel = 'mix_out';
  }

  if (filterGraph.length) {
    command.complexFilter(filterGraph, finalOutputLabel);
  }

  command.format(format);

  return new Promise((resolve, reject) => {
    command
      .on('end', () => {
        resolve({
          outputPath,
          fileName: path.basename(outputPath),
          isPreview: preview,
        });
      })
      .on('error', (error) => {
        reject(error);
      })
      .save(outputPath);
  });
};

app.whenReady().then(async () => {
  await createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('dialog:select-audio', async () => {
  const file = await pickAudioFile();
  if (!file) {
    return null;
  }
  const metadata = await probeMetadata(file.path);
  return { ...file, metadata };
});

ipcMain.handle('audio:get-metadata', async (_event, filePath) => probeMetadata(filePath));

ipcMain.handle('audio:process', async (_event, options) => {
  const result = await processAudio(options);
  return result;
});

ipcMain.handle('file:get-url', (_event, filePath) => pathToFileURL(filePath).href);

ipcMain.handle('file:open-in-folder', (_event, filePath) => {
  if (!filePath) return false;
  shell.showItemInFolder(filePath);
  return true;
});

