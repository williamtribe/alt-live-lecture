/**
 * Electron Main Process
 * Handles app lifecycle, window management, and IPC
 */

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, exec } = require('child_process');
const os = require('os');

// Path helpers
const DATA_DIR = path.join(os.homedir(), '.local', 'share', 'alt-live-lecture');
const TRANSCRIPTS_DIR = path.join(DATA_DIR, 'transcripts');
const CURRENT_TRANSCRIPT = path.join(DATA_DIR, 'current.txt');
const COURSES_FILE = path.join(DATA_DIR, 'courses.json');
const NOTES_DIR = path.join(DATA_DIR, 'notes');

let mainWindow;
let recordingProcess = null;
let transcriptWatcher = null;

// OpenCode auth file path
const OPENCODE_AUTH_FILE = path.join(os.homedir(), '.local', 'share', 'opencode', 'auth.json');

// Create main window
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    titleBarStyle: 'hiddenInset', // Mac-style titlebar
    backgroundColor: '#1f2937',
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Open DevTools in development
  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }

  // Always open DevTools for debugging
  mainWindow.webContents.openDevTools();

  // Log when page is loaded
  mainWindow.webContents.on('did-finish-load', () => {
    console.log('Page loaded successfully');
  });

  // Log any console messages from renderer
  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    console.log(`[Renderer] ${message}`);
  });
}

// App lifecycle
app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// Ensure data directories exist
function ensureDirectories() {
  [DATA_DIR, TRANSCRIPTS_DIR].forEach((dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
}

ensureDirectories();

// ══════════════════════════════════════════════════════════════
// Data Layer: Course > Note > Recording
// ══════════════════════════════════════════════════════════════
const COURSES_DIR = path.join(DATA_DIR, 'courses');

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function coursePath(courseId) { return path.join(COURSES_DIR, courseId); }
function courseJsonPath(courseId) { return path.join(coursePath(courseId), 'course.json'); }
function notePath(courseId, noteId) { return path.join(coursePath(courseId), 'notes', noteId); }
function noteJsonPath(courseId, noteId) { return path.join(notePath(courseId, noteId), 'note.json'); }
function recPath(courseId, noteId, recId) { return path.join(notePath(courseId, noteId), 'recordings', recId); }

// ══════════════════════════════════════════════════════════════
// IPC: Course CRUD
// ══════════════════════════════════════════════════════════════

ipcMain.handle('list-courses', async () => {
  try {
    if (!fs.existsSync(COURSES_DIR)) return [];
    return fs.readdirSync(COURSES_DIR)
      .filter(d => fs.existsSync(courseJsonPath(d)))
      .map(d => readJson(courseJsonPath(d)))
      .filter(Boolean)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  } catch { return []; }
});

ipcMain.handle('create-course', async (event, { id, name }) => {
  try {
    if (fs.existsSync(courseJsonPath(id))) {
      return { success: false, error: 'Course already exists' };
    }
    const course = {
      id,
      name: name || id,
      createdAt: new Date().toISOString(),
    };
    writeJson(courseJsonPath(id), course);
    fs.mkdirSync(path.join(coursePath(id), 'notes'), { recursive: true });
    return { success: true, course };
  } catch (e) { return { success: false, error: e.message }; }
});

ipcMain.handle('delete-course', async (event, courseId) => {
  try {
    if (fs.existsSync(coursePath(courseId))) {
      fs.rmSync(coursePath(courseId), { recursive: true, force: true });
    }
    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
});

// ══════════════════════════════════════════════════════════════
// IPC: Note CRUD (inside a course)
// ══════════════════════════════════════════════════════════════

ipcMain.handle('list-notes', async (event, courseId) => {
  try {
    const notesDir = path.join(coursePath(courseId), 'notes');
    if (!fs.existsSync(notesDir)) return [];
    return fs.readdirSync(notesDir)
      .filter(d => fs.existsSync(noteJsonPath(courseId, d)))
      .map(d => readJson(noteJsonPath(courseId, d)))
      .filter(Boolean)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  } catch (e) { return []; }
});

ipcMain.handle('create-note', async (event, { courseId, title }) => {
  try {
    const noteId = generateId();
    fs.mkdirSync(path.join(notePath(courseId, noteId), 'recordings'), { recursive: true });

    const note = {
      id: noteId, courseId, title,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pdfPath: null,
      totalPages: 0,
      slides: [],       // [{ page, pdfText, transcript }]
      recordings: [],   // [{ id, startedAt, language, transcriptFile, slideMarkers }]
    };
    writeJson(noteJsonPath(courseId, noteId), note);
    return { success: true, note };
  } catch (e) { return { success: false, error: e.message }; }
});

ipcMain.handle('delete-note', async (event, { courseId, noteId }) => {
  try {
    const dir = notePath(courseId, noteId);
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
});

ipcMain.handle('get-note', async (event, { courseId, noteId }) => {
  const note = readJson(noteJsonPath(courseId, noteId));
  if (!note) return { success: false, error: 'Note not found' };
  return { success: true, note };
});

// Attach PDF to note
ipcMain.handle('attach-pdf', async (event, { courseId, noteId, pdfSourcePath, totalPages, slideTexts }) => {
  try {
    const dir = notePath(courseId, noteId);
    const destPath = path.join(dir, 'slides.pdf');
    fs.copyFileSync(pdfSourcePath, destPath);

    const note = readJson(noteJsonPath(courseId, noteId));
    note.pdfPath = destPath;
    note.totalPages = totalPages || 0;
    note.updatedAt = new Date().toISOString();

    // Initialize slides from PDF
    if (slideTexts) {
      note.slides = [];
      for (let i = 1; i <= totalPages; i++) {
        note.slides.push({ page: i, pdfText: slideTexts[i] || '', transcript: '' });
      }
    }
    writeJson(noteJsonPath(courseId, noteId), note);
    return { success: true, pdfPath: destPath };
  } catch (e) { return { success: false, error: e.message }; }
});

// Update slide transcript
ipcMain.handle('update-slide-transcript', async (event, { courseId, noteId, page, transcript, startTime, endTime }) => {
  try {
    const note = readJson(noteJsonPath(courseId, noteId));
    if (!note) return { success: false };

    let slide = note.slides.find(s => s.page === page);
    if (!slide) {
      slide = { page, pdfText: '', transcript: '' };
      note.slides.push(slide);
      note.slides.sort((a, b) => a.page - b.page);
    }
    if (transcript) {
      slide.transcript = slide.transcript ? slide.transcript + ' ' + transcript : transcript;
    }
    if (startTime && !slide.startTime) slide.startTime = startTime;
    if (endTime) slide.endTime = endTime;

    note.updatedAt = new Date().toISOString();
    writeJson(noteJsonPath(courseId, noteId), note);
    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
});

// ══════════════════════════════════════════════════════════════
// IPC: Recording (within a note)
// ══════════════════════════════════════════════════════════════

ipcMain.handle('start-note-recording', async (event, { courseId, noteId, language, inputSource, startSlide }) => {
  if (recordingProcess) return { success: false, error: 'Already recording' };

  try {
    const note = readJson(noteJsonPath(courseId, noteId));
    if (!note) return { success: false, error: 'Note not found' };

    const recId = 'rec-' + generateId();
    const recDir = recPath(courseId, noteId, recId);
    fs.mkdirSync(recDir, { recursive: true });

    const transcriptFile = path.join(recDir, 'transcript.txt');
    const args = ['start', '-c', courseId, '-n', recId, '-l', language || 'en', '-o', transcriptFile];
    if (inputSource && inputSource !== 'mic') args.push('-i', inputSource);

    console.log('Starting recording:', args);

    recordingProcess = spawn('alt-lecture', args, {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env },
    });

    recordingProcess.stdout.on('data', (d) => mainWindow?.webContents.send('recording-log', d.toString()));
    recordingProcess.stderr.on('data', (d) => mainWindow?.webContents.send('recording-error', d.toString()));
    recordingProcess.on('error', (e) => { recordingProcess = null; mainWindow?.webContents.send('recording-stopped'); });
    recordingProcess.on('close', () => { recordingProcess = null; mainWindow?.webContents.send('recording-stopped'); });

    // Save recording metadata
    const recEntry = {
      id: recId,
      transcriptFile,
      startedAt: new Date().toISOString(),
      language: language || 'en',
      startSlide: startSlide || 1,
      slideMarkers: [{ slide: startSlide || 1, timestamp: new Date().toISOString() }],
    };
    note.recordings.push(recEntry);
    note.updatedAt = new Date().toISOString();
    writeJson(noteJsonPath(courseId, noteId), note);

    // Watch transcript file
    watchTranscriptFile(transcriptFile);

    return { success: true, recordingId: recId };
  } catch (e) { return { success: false, error: e.message }; }
});

ipcMain.handle('stop-recording', async () => {
  if (recordingProcess) {
    recordingProcess.kill('SIGINT');
    recordingProcess = null;
    if (transcriptWatcher) { clearInterval(transcriptWatcher); transcriptWatcher = null; }
    return { success: true };
  }
  return { success: false, error: 'Not recording' };
});

ipcMain.handle('is-recording', async () => !!recordingProcess);

// Add slide marker during recording
ipcMain.handle('add-slide-marker', async (event, { courseId, noteId, recordingId, slideNumber }) => {
  try {
    const note = readJson(noteJsonPath(courseId, noteId));
    if (!note) return { success: false };

    const rec = note.recordings.find(r => r.id === recordingId);
    if (!rec) return { success: false };

    rec.slideMarkers.push({ slide: slideNumber, timestamp: new Date().toISOString() });
    note.updatedAt = new Date().toISOString();
    writeJson(noteJsonPath(courseId, noteId), note);

    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
});

// Transcript watcher
function watchTranscriptFile(filePath) {
  if (transcriptWatcher) clearInterval(transcriptWatcher);

  transcriptWatcher = setInterval(() => {
    if (!fs.existsSync(filePath)) return;
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const cleaned = content.split('\n').slice(-50).map(l => {
        return l.replace(/\[2K\]/g, '').replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').replace(/\s+/g, ' ').trim();
      }).filter(l => l && !l.startsWith('#') && l.length > 0).join('\n');
      if (cleaned) mainWindow?.webContents.send('transcript-update', cleaned);
    } catch {}
  }, 2000);
}

// ══════════════════════════════════════════════════════════════
// IPC: Note Segments (slide-text pairs for review)
// ══════════════════════════════════════════════════════════════

// Add a segment (slide range + text)
ipcMain.handle('add-segment', async (event, { courseId, noteId, slideFrom, slideTo, text }) => {
  try {
    const note = readJson(noteJsonPath(courseId, noteId));
    if (!note) return { success: false, error: 'Note not found' };

    if (!note.segments) note.segments = [];

    note.segments.push({
      id: generateId(),
      slideFrom,
      slideTo,
      text: text || '',
      createdAt: new Date().toISOString(),
    });

    // Sort by slide range
    note.segments.sort((a, b) => a.slideFrom - b.slideFrom);
    note.updatedAt = new Date().toISOString();
    writeJson(noteJsonPath(courseId, noteId), note);

    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
});

// Update a segment's text
ipcMain.handle('update-segment', async (event, { courseId, noteId, segmentId, text, slideFrom, slideTo }) => {
  try {
    const note = readJson(noteJsonPath(courseId, noteId));
    if (!note) return { success: false };

    const seg = (note.segments || []).find(s => s.id === segmentId);
    if (!seg) return { success: false };

    if (text !== undefined) seg.text = text;
    if (slideFrom !== undefined) seg.slideFrom = slideFrom;
    if (slideTo !== undefined) seg.slideTo = slideTo;

    note.segments.sort((a, b) => a.slideFrom - b.slideFrom);
    note.updatedAt = new Date().toISOString();
    writeJson(noteJsonPath(courseId, noteId), note);

    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
});

// Delete a segment
ipcMain.handle('delete-segment', async (event, { courseId, noteId, segmentId }) => {
  try {
    const note = readJson(noteJsonPath(courseId, noteId));
    if (!note) return { success: false };

    note.segments = (note.segments || []).filter(s => s.id !== segmentId);
    note.updatedAt = new Date().toISOString();
    writeJson(noteJsonPath(courseId, noteId), note);

    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
});

// ══════════════════════════════════════════════════════════════
// IPC: Chat Sessions
// ══════════════════════════════════════════════════════════════

function sessionsDir(courseId, noteId) {
  return path.join(notePath(courseId, noteId), 'sessions');
}

function sessionFilePath(courseId, noteId, sessionId) {
  return path.join(sessionsDir(courseId, noteId), `${sessionId}.json`);
}

ipcMain.handle('list-sessions', async (event, { courseId, noteId }) => {
  try {
    const dir = sessionsDir(courseId, noteId);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter(f => f.endsWith('.json'))
      .map(f => readJson(path.join(dir, f)))
      .filter(Boolean)
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  } catch { return []; }
});

ipcMain.handle('create-session', async (event, { courseId, noteId, title }) => {
  try {
    const id = generateId();
    const dir = sessionsDir(courseId, noteId);
    fs.mkdirSync(dir, { recursive: true });

    const session = {
      id,
      title: title || `Session ${new Date().toLocaleString()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    writeJson(sessionFilePath(courseId, noteId, id), session);
    return { success: true, session };
  } catch (e) { return { success: false, error: e.message }; }
});

ipcMain.handle('get-session', async (event, { courseId, noteId, sessionId }) => {
  const session = readJson(sessionFilePath(courseId, noteId, sessionId));
  if (!session) return { success: false };
  return { success: true, session };
});

ipcMain.handle('save-session-messages', async (event, { courseId, noteId, sessionId, messages }) => {
  try {
    const fp = sessionFilePath(courseId, noteId, sessionId);
    const session = readJson(fp);
    if (!session) return { success: false };
    session.messages = messages;
    session.updatedAt = new Date().toISOString();
    writeJson(fp, session);
    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
});

ipcMain.handle('delete-session', async (event, { courseId, noteId, sessionId }) => {
  try {
    const fp = sessionFilePath(courseId, noteId, sessionId);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
});

// Get transcript content
ipcMain.handle('get-transcript', async (event, filePath) => {
  try { return { success: true, content: fs.readFileSync(filePath, 'utf-8') }; }
  catch (e) { return { success: false, error: e.message }; }
});

// Import external file (audio or text) into a note
ipcMain.handle('import-file', async (event, { courseId, noteId, filePath, type }) => {
  try {
    const note = readJson(noteJsonPath(courseId, noteId));
    if (!note) return { success: false, error: 'Note not found' };

    const recId = 'imp-' + generateId();
    const recDir = recPath(courseId, noteId, recId);
    fs.mkdirSync(recDir, { recursive: true });

    const ext = path.extname(filePath);
    const fileName = path.basename(filePath);

    if (type === 'audio') {
      // Copy audio file
      const destAudio = path.join(recDir, 'audio' + ext);
      fs.copyFileSync(filePath, destAudio);

      const transcriptFile = path.join(recDir, 'transcript.txt');

      // Auto-transcribe with Whisper (async - don't block UI)
      mainWindow?.webContents.send('recording-log', 'Transcribing audio with Whisper... This may take a few minutes.');

      // Start transcription in background
      const whisperCmd = `whisper "${destAudio}" --model turbo --output_format txt --output_dir "${recDir}" --language en`;
      exec(whisperCmd, { timeout: 600000 }, (err, stdout, stderr) => {
        const whisperOutput = path.join(recDir, path.basename(destAudio, ext) + '.txt');
        if (!err && fs.existsSync(whisperOutput)) {
          fs.renameSync(whisperOutput, transcriptFile);
          // Update note with transcript content
          const updatedNote = readJson(noteJsonPath(courseId, noteId));
          const updatedRec = updatedNote.recordings.find(r => r.id === recId);
          if (updatedRec) {
            updatedRec.content = fs.readFileSync(transcriptFile, 'utf-8').substring(0, 100000);
            updatedRec.transcriptFile = transcriptFile;
            writeJson(noteJsonPath(courseId, noteId), updatedNote);
          }
          mainWindow?.webContents.send('recording-log', 'Transcription complete!');
          mainWindow?.webContents.send('transcription-complete', { courseId, noteId, recId });
        } else {
          console.error('Whisper failed:', err?.message, stderr);
          fs.writeFileSync(transcriptFile, '(transcription failed)', 'utf-8');
          mainWindow?.webContents.send('recording-error', 'Transcription failed');
        }
      });

      const transcriptContent = '(transcribing...)';

      note.recordings.push({
        id: recId,
        type: 'imported-audio',
        audioFile: destAudio,
        transcriptFile,
        originalName: fileName,
        importedAt: new Date().toISOString(),
        content: transcriptContent.substring(0, 100000),
        slideMarkers: [],
      });

    } else if (type === 'text') {
      // Copy text file
      const destText = path.join(recDir, 'transcript.txt');
      fs.copyFileSync(filePath, destText);

      // Also read content and try to assign to slides if possible
      const content = fs.readFileSync(filePath, 'utf-8');

      note.recordings.push({
        id: recId,
        type: 'imported-text',
        audioFile: null,
        transcriptFile: destText,
        originalName: fileName,
        importedAt: new Date().toISOString(),
        content: content.substring(0, 100000), // store first 100k chars
        slideMarkers: [],
      });
    }

    note.updatedAt = new Date().toISOString();
    writeJson(noteJsonPath(courseId, noteId), note);

    return { success: true, recordingId: recId, type };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

// Open file dialog
ipcMain.handle('open-file-dialog', async (event, { filters }) => {
  const { dialog } = require('electron');
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: filters || [
      { name: 'All Supported', extensions: ['mp3', 'wav', 'm4a', 'ogg', 'txt', 'md', 'srt'] },
      { name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'ogg', 'webm'] },
      { name: 'Text', extensions: ['txt', 'md', 'srt'] },
    ],
  });

  if (result.canceled || !result.filePaths[0]) {
    return { success: false };
  }

  const filePath = result.filePaths[0];
  const ext = path.extname(filePath).toLowerCase();
  const audioExts = ['.mp3', '.wav', '.m4a', '.ogg', '.webm', '.flac', '.aac'];
  const textExts = ['.txt', '.md', '.srt', '.vtt'];
  
  let type = 'unknown';
  if (audioExts.includes(ext)) type = 'audio';
  else if (textExts.includes(ext)) type = 'text';

  return { success: true, filePath, type, fileName: path.basename(filePath) };
});

// Open file in system editor
ipcMain.handle('open-file', async (event, filePath) => {
  const { shell } = require('electron');
  shell.openPath(filePath);
  return { success: true };
});

// List available Ollama models
ipcMain.handle('list-ollama-models', async () => {
  try {
    const http = require('http');
    return new Promise((resolve) => {
      http.get('http://localhost:11434/api/tags', (res) => {
        let data = '';
        res.on('data', (chunk) => data += chunk);
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            resolve({ success: true, models: parsed.models.map(m => m.name) });
          } catch {
            resolve({ success: false, models: [] });
          }
        });
      }).on('error', () => {
        resolve({ success: false, models: [] });
      });
    });
  } catch {
    return { success: false, models: [] };
  }
});

// Chat proxy - routes to Ollama, Anthropic, or OpenAI Codex through main process
ipcMain.handle('ollama-chat', async (event, params) => {
  const { _provider, model, messages, accessToken } = params;

  // Anthropic API
  if (_provider === 'anthropic') {
    console.log('Calling Anthropic API with model:', model);
    const result = await callAnthropicAPI(model, messages, accessToken);
    console.log('Anthropic result:', JSON.stringify(result).substring(0, 200));
    return result;
  }

  // OpenAI Codex API (OAuth login)
  if (_provider === 'openai-codex') {
    console.log('Calling OpenAI Codex API with model:', model);
    const result = await callOpenAICodexAPI(model, messages, accessToken);
    console.log('OpenAI Codex result:', JSON.stringify(result).substring(0, 200));
    return result;
  }

  // Default: Ollama
  const http = require('http');
  return new Promise((resolve) => {
    const postData = JSON.stringify({ model, messages, stream: false });

    const req = http.request({
      hostname: 'localhost',
      port: 11434,
      path: '/api/chat',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
      },
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ success: true, content: parsed.message?.content || '' });
        } catch (e) {
          resolve({ success: false, error: 'Failed to parse response' });
        }
      });
    });

    req.on('error', (e) => {
      resolve({ success: false, error: `Ollama not reachable: ${e.message}` });
    });

    req.write(postData);
    req.end();
  });
});

// OpenAI Codex Responses API call
async function callOpenAICodexAPI(model, messages, accessToken) {
  const https = require('https');

  // Extract accountId from JWT
  let accountId = '';
  try {
    const parts = accessToken.split('.');
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    accountId = payload['https://api.openai.com/auth']?.chatgpt_account_id || '';
  } catch {}

  // Convert messages to Responses API format
  const systemMsgs = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
  const chatMsgs = messages.filter(m => m.role !== 'system');

  // Responses API expects input as a list of message objects
  const input = chatMsgs.map(m => ({
    role: m.role,
    content: m.content,
  }));

  const postData = JSON.stringify({
    model,
    input,
    instructions: systemMsgs || 'You are a helpful assistant.',
    store: false,
    stream: true,
  });

  console.log('OpenAI Codex request body:', postData.substring(0, 300));

  return new Promise((resolve) => {
    const req = https.request({
      hostname: 'chatgpt.com',
      path: '/backend-api/codex/responses',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
        'ChatGPT-Account-Id': accountId,
        'Content-Length': Buffer.byteLength(postData),
      },
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        console.log('OpenAI Codex response status:', res.statusCode);
        console.log('OpenAI Codex raw response:', data.substring(0, 500));

        // Check for error (non-streaming JSON response)
        if (res.statusCode !== 200) {
          try {
            const parsed = JSON.parse(data);
            resolve({ success: false, error: parsed.detail || parsed.error?.message || data.substring(0, 200) });
          } catch {
            resolve({ success: false, error: data.substring(0, 200) });
          }
          return;
        }

        // Parse SSE streaming response
        let fullText = '';
        const lines = data.split('\n');
        for (const line of lines) {
          if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
          try {
            const json = JSON.parse(line.slice(6));
            // Responses API stream events
            if (json.type === 'response.output_text.delta') {
              fullText += json.delta || '';
            } else if (json.type === 'response.completed' || json.type === 'response.done') {
              const resp = json.response || json;
              if (resp.output_text) fullText = resp.output_text;
              else if (resp.output) {
                fullText = resp.output
                  .filter(o => o.type === 'message')
                  .map(o => o.content?.map(c => c.text).join('') || '')
                  .join('');
              }
            }
          } catch {}
        }

        if (fullText) {
          resolve({ success: true, content: fullText });
        } else {
          resolve({ success: false, error: 'No content in response' });
        }
      });
    });

    req.on('error', (e) => {
      resolve({ success: false, error: `OpenAI API error: ${e.message}` });
    });

    req.write(postData);
    req.end();
  });
}

// Anthropic Messages API call
async function callAnthropicAPI(model, messages, accessToken) {
  const https = require('https');

  // Convert messages format: separate system from user/assistant
  const systemMsgs = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
  const chatMsgs = messages.filter(m => m.role !== 'system').map(m => ({
    role: m.role,
    content: m.content,
  }));

  // Required prefix for OAuth token to work - must be separate array element
  const REQUIRED_PREFIX = "You are Claude Code, Anthropic's official CLI for Claude.";

  const systemArray = [
    { type: 'text', text: REQUIRED_PREFIX },
  ];
  if (systemMsgs) {
    systemArray.push({ type: 'text', text: systemMsgs });
  }

  // Only specific models require extended thinking
  const needsThinking = model.includes('sonnet-4-5') || model.includes('opus-4');

  const body = {
    model,
    max_tokens: needsThinking ? 8192 : 4096,
    system: systemArray,
    messages: chatMsgs,
  };

  if (needsThinking) {
    body.thinking = { type: 'enabled', budget_tokens: 2048 };
  }

  const postData = JSON.stringify(body);

  console.log('Anthropic request body:', postData.substring(0, 500));

  return new Promise((resolve) => {
    const req = https.request({
      hostname: 'api.anthropic.com',
      path: '/v1/messages?beta=true',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'oauth-2025-04-20,interleaved-thinking-2025-05-14',
        'User-Agent': 'claude-cli/2.1.2 (external, cli)',
        'Content-Length': Buffer.byteLength(postData),
      },
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        console.log('Anthropic response status:', res.statusCode);
        console.log('Anthropic raw response:', data.substring(0, 500));
        try {
          const parsed = JSON.parse(data);
          if (parsed.error) {
            resolve({ success: false, error: parsed.error.message || JSON.stringify(parsed.error) });
          } else {
            // Extract text content (skip thinking blocks)
            const text = parsed.content
              ?.filter(c => c.type === 'text')
              .map(c => c.text)
              .join('') || '';
            resolve({ success: true, content: text });
          }
        } catch (e) {
          resolve({ success: false, error: `Parse error: ${data.substring(0, 200)}` });
        }
      });
    });

    req.on('error', (e) => {
      resolve({ success: false, error: `Anthropic API error: ${e.message}` });
    });

    req.write(postData);
    req.end();
  });
}

// ── Auth File ──────────────────────────────────────────────────
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const OPENAI_CLIENT_ID = 'app_EMoamEEZ73f0CkXaXp7hrann';
const OPENAI_ISSUER = 'https://auth.openai.com';
const OAUTH_PORT = 1455; // same as opencode
let oauthCallbackServer = null;

function readAuth() {
  try {
    if (fs.existsSync(AUTH_FILE)) return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf-8'));
  } catch {}
  return {};
}

function writeAuth(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(AUTH_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

// Get stored auth for a provider
ipcMain.handle('get-auth', async (event, provider) => {
  const auth = readAuth();
  const entry = auth[provider];
  if (!entry || !entry.access) {
    return { success: false, error: 'Not logged in' };
  }
  if (entry.expires && Date.now() > entry.expires) {
    // Try refresh
    const refreshed = await refreshToken(provider, entry);
    if (refreshed) return { success: true, ...refreshed };
    return { success: false, error: 'Token expired. Please login again.' };
  }
  return { success: true, accessToken: entry.access, expires: entry.expires };
});

// OAuth start - generate auth URL and handle callback
ipcMain.handle('oauth-start', async (event, provider) => {
  const crypto = require('crypto');

  // Generate PKCE
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');

  const { shell } = require('electron');

  if (provider === 'openai') {
    // Start local callback server
    const redirectUri = `http://localhost:${OAUTH_PORT}/auth/callback`;

    return new Promise((resolve) => {
      startOAuthCallbackServer(verifier, state, resolve);

      const url = new URL(`${OPENAI_ISSUER}/oauth/authorize`);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('client_id', OPENAI_CLIENT_ID);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('scope', 'openid profile email offline_access');
      url.searchParams.set('code_challenge', challenge);
      url.searchParams.set('code_challenge_method', 'S256');
      url.searchParams.set('id_token_add_organizations', 'true');
      url.searchParams.set('codex_cli_simplified_flow', 'true');
      url.searchParams.set('state', state);

      shell.openExternal(url.toString());
    });

  } else if (provider === 'anthropic') {
    const ANTHROPIC_CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
    const url = new URL('https://claude.ai/oauth/authorize');
    url.searchParams.set('code', 'true');
    url.searchParams.set('client_id', ANTHROPIC_CLIENT_ID);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', 'https://console.anthropic.com/oauth/code/callback');
    url.searchParams.set('scope', 'org:create_api_key user:profile user:inference');
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('state', verifier);

    shell.openExternal(url.toString());
    return { success: true, verifier };
  }

  return { success: false, error: 'Unknown provider' };
});

// Local OAuth callback server for OpenAI
function startOAuthCallbackServer(verifier, expectedState, resolve) {
  const http = require('http');

  // Close existing server if any
  if (oauthCallbackServer) {
    oauthCallbackServer.close();
    oauthCallbackServer = null;
  }

  const HTML_SUCCESS = `<!doctype html><html><body style="background:#111;color:#eee;display:flex;justify-content:center;align-items:center;height:100vh;font-family:system-ui;">
    <div style="text-align:center"><h1>Login successful!</h1><p>You can close this tab and return to the app.</p></div></body></html>`;
  const HTML_ERROR = (msg) => `<!doctype html><html><body style="background:#111;color:#eee;display:flex;justify-content:center;align-items:center;height:100vh;font-family:system-ui;">
    <div style="text-align:center"><h1>Login failed</h1><p>${msg}</p></div></body></html>`;

  oauthCallbackServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${OAUTH_PORT}`);

    if (url.pathname === '/auth/callback') {
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const error = url.searchParams.get('error');

      if (error) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(HTML_ERROR(error));
        resolve({ success: false, error });
        oauthCallbackServer.close();
        oauthCallbackServer = null;
        return;
      }

      if (!code || state !== expectedState) {
        res.writeHead(400, { 'Content-Type': 'text/html' });
        res.end(HTML_ERROR('Invalid state or missing code'));
        resolve({ success: false, error: 'Invalid callback' });
        oauthCallbackServer.close();
        oauthCallbackServer = null;
        return;
      }

      // Exchange code for tokens
      try {
        const redirectUri = `http://localhost:${OAUTH_PORT}/auth/callback`;
        const tokenBody = new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: OPENAI_CLIENT_ID,
          code_verifier: verifier,
        }).toString();

        const tokenResult = await fetchPost(`${OPENAI_ISSUER}/oauth/token`, tokenBody, {
          'Content-Type': 'application/x-www-form-urlencoded',
        });

        if (tokenResult.access_token) {
          // Extract accountId from JWT
          let accountId = '';
          try {
            const parts = tokenResult.access_token.split('.');
            const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
            accountId = payload['https://api.openai.com/auth']?.chatgpt_account_id || '';
          } catch {}

          // Save to auth file
          const authData = readAuth();
          authData.openai = {
            type: 'oauth',
            refresh: tokenResult.refresh_token,
            access: tokenResult.access_token,
            expires: Date.now() + (tokenResult.expires_in || 86400) * 1000,
            accountId,
          };
          writeAuth(authData);

          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(HTML_SUCCESS);
          resolve({ success: true });
        } else {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(HTML_ERROR('Token exchange failed'));
          resolve({ success: false, error: 'Token exchange failed' });
        }
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'text/html' });
        res.end(HTML_ERROR(e.message));
        resolve({ success: false, error: e.message });
      }

      oauthCallbackServer.close();
      oauthCallbackServer = null;
    } else {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  oauthCallbackServer.listen(OAUTH_PORT, () => {
    console.log(`OAuth callback server listening on port ${OAUTH_PORT}`);
  });

  // Auto-close after 5 minutes
  setTimeout(() => {
    if (oauthCallbackServer) {
      oauthCallbackServer.close();
      oauthCallbackServer = null;
    }
  }, 300000);
}

// Exchange authorization code for tokens
ipcMain.handle('oauth-exchange', async (event, { provider, code, verifier }) => {
  try {
    const https = require('https');
    const http = require('http');

    if (provider === 'anthropic') {
      const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
      const splits = code.split('#');

      const body = new URLSearchParams({
        code: splits[0],
        state: splits[1] || '',
        grant_type: 'authorization_code',
        client_id: CLIENT_ID,
        redirect_uri: 'https://console.anthropic.com/oauth/code/callback',
        code_verifier: verifier,
      }).toString();

      const result = await fetchPost('https://console.anthropic.com/v1/oauth/token', body, {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json',
        'User-Agent': 'alt-live-lecture/0.1.0',
      });

      if (result.error) {
        return { success: false, error: result.error };
      }

      const authData = readAuth();
      authData.anthropic = {
        type: 'oauth',
        refresh: result.refresh_token,
        access: result.access_token,
        expires: Date.now() + result.expires_in * 1000,
      };
      writeAuth(authData);

      return { success: true };
    }

    return { success: false, error: 'Unknown provider' };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

// Helper: POST with JSON response
function fetchPost(url, body, headers) {
  return new Promise((resolve) => {
    const urlObj = new URL(url);
    const options = {
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      method: 'POST',
      headers: {
        ...headers,
        'Content-Length': Buffer.byteLength(body),
      },
    };

    const req = require('https').request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch { resolve({ error: data }); }
      });
    });

    req.on('error', (e) => resolve({ error: e.message }));
    req.write(body);
    req.end();
  });
}

// Refresh expired token
async function refreshToken(provider, entry) {
  if (provider === 'anthropic' && entry.refresh) {
    const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: entry.refresh,
      client_id: CLIENT_ID,
    }).toString();

    const result = await fetchPost('https://console.anthropic.com/v1/oauth/token', body, {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json',
      'User-Agent': 'claude-cli/2.1.2 (external, cli)',
    });

    if (result.access_token) {
      const authData = readAuth();
      authData.anthropic = {
        type: 'oauth',
        refresh: result.refresh_token || entry.refresh,
        access: result.access_token,
        expires: Date.now() + result.expires_in * 1000,
      };
      writeAuth(authData);
      return { accessToken: result.access_token, expires: authData.anthropic.expires };
    }
  }

  if (provider === 'openai' && entry.refresh) {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: entry.refresh,
      client_id: OPENAI_CLIENT_ID,
    }).toString();

    const result = await fetchPost(`${OPENAI_ISSUER}/oauth/token`, body, {
      'Content-Type': 'application/x-www-form-urlencoded',
    });

    if (result.access_token) {
      const authData = readAuth();
      authData.openai = {
        type: 'oauth',
        refresh: result.refresh_token || entry.refresh,
        access: result.access_token,
        expires: Date.now() + (result.expires_in || 86400) * 1000,
      };
      writeAuth(authData);
      return { accessToken: result.access_token, expires: authData.openai.expires };
    }
  }

  return null;
}
