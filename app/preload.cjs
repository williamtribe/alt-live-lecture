/**
 * Electron Preload Script
 * Exposes safe IPC methods to renderer process
 */

const { contextBridge, ipcRenderer } = require('electron');

console.log('Preload script loaded!');

// Expose API to renderer
contextBridge.exposeInMainWorld('electronAPI', {
  // Courses
  listCourses: () => ipcRenderer.invoke('list-courses'),
  createCourse: (options) => ipcRenderer.invoke('create-course', options),
  deleteCourse: (courseId) => ipcRenderer.invoke('delete-course', courseId),

  // Notes (inside a course)
  listNotes: (courseId) => ipcRenderer.invoke('list-notes', courseId),
  createNote: (options) => ipcRenderer.invoke('create-note', options),
  deleteNote: (options) => ipcRenderer.invoke('delete-note', options),
  getNote: (options) => ipcRenderer.invoke('get-note', options),
  attachPdf: (options) => ipcRenderer.invoke('attach-pdf', options),
  updateSlideTranscript: (options) => ipcRenderer.invoke('update-slide-transcript', options),
  addSegment: (options) => ipcRenderer.invoke('add-segment', options),
  updateSegment: (options) => ipcRenderer.invoke('update-segment', options),
  deleteSegment: (options) => ipcRenderer.invoke('delete-segment', options),

  // Recording (inside a note)
  startNoteRecording: (options) => ipcRenderer.invoke('start-note-recording', options),
  stopRecording: () => ipcRenderer.invoke('stop-recording'),
  isRecording: () => ipcRenderer.invoke('is-recording'),
  addSlideMarker: (options) => ipcRenderer.invoke('add-slide-marker', options),
  importFile: (options) => ipcRenderer.invoke('import-file', options),
  openFileDialog: (options) => ipcRenderer.invoke('open-file-dialog', options || {}),

  // Chat Sessions
  listSessions: (options) => ipcRenderer.invoke('list-sessions', options),
  createSession: (options) => ipcRenderer.invoke('create-session', options),
  getSession: (options) => ipcRenderer.invoke('get-session', options),
  saveSessionMessages: (options) => ipcRenderer.invoke('save-session-messages', options),
  deleteSession: (options) => ipcRenderer.invoke('delete-session', options),

  // Transcript
  getTranscript: (path) => ipcRenderer.invoke('get-transcript', path),
  cleanTranscript: (path) => ipcRenderer.invoke('clean-transcript', path),

  // Embeddings & Search
  generateEmbeddings: (path) => ipcRenderer.invoke('generate-embeddings', path),
  semanticSearch: (params) => ipcRenderer.invoke('semantic-search', params),

  // File operations
  openFile: (path) => ipcRenderer.invoke('open-file', path),

  // AI models
  listOllamaModels: () => ipcRenderer.invoke('list-ollama-models'),
  ollamaChat: (params) => ipcRenderer.invoke('ollama-chat', params),

  // Auth
  getAuth: (provider) => ipcRenderer.invoke('get-auth', provider),
  oauthStart: (provider) => ipcRenderer.invoke('oauth-start', provider),
  oauthExchange: (params) => ipcRenderer.invoke('oauth-exchange', params),

  // Event listeners
  onTranscriptUpdate: (callback) => {
    ipcRenderer.on('transcript-update', (event, data) => callback(data));
  },
  onRecordingStopped: (callback) => {
    ipcRenderer.on('recording-stopped', () => callback());
  },
  onRecordingLog: (callback) => {
    ipcRenderer.on('recording-log', (event, data) => callback(data));
  },
  onRecordingError: (callback) => {
    ipcRenderer.on('recording-error', (event, data) => callback(data));
  },
  onAutoCleanTranscript: (callback) => {
    ipcRenderer.on('auto-clean-transcript', () => callback());
  },
  onTranscriptionComplete: (callback) => {
    ipcRenderer.on('transcription-complete', (event, data) => callback(data));
  },
});
