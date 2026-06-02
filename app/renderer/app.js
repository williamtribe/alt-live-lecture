/**
 * Alt Live Lecture - Frontend App Logic
 */

console.log('App.js loaded!');
console.log('electronAPI available:', !!window.electronAPI);

if (!window.electronAPI) {
  console.error('electronAPI not available! Preload might have failed.');
}

// State
let isRecording = false;
let currentSlideNumber = 1;
let slides = [];
let coursesCache = [];
let currentNoteId = null;
let currentRecordingId = null;

// Slide-transcript tracking
let slideStartTime = null;        // when current slide started
let transcriptSinceSlide = '';    // accumulated transcript since last slide change
let lastTranscriptLength = 0;    // to detect new transcript content
let settings = {
  openaiKey: '',
  autoClean: true,
  autoEmbed: false,
};

// ── Toast ──────────────────────────────────────────────────────
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type} fade-in`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// ── Settings ───────────────────────────────────────────────────
function loadSettings() {
  const saved = localStorage.getItem('settings');
  if (saved) {
    settings = { ...settings, ...JSON.parse(saved) };
    document.getElementById('openaiKey').value = settings.openaiKey || '';
    document.getElementById('autoClean').checked = settings.autoClean;
    document.getElementById('autoEmbed').checked = settings.autoEmbed;
  }
}

function saveSettings() {
  settings.openaiKey = document.getElementById('openaiKey').value;
  settings.autoClean = document.getElementById('autoClean').checked;
  settings.autoEmbed = document.getElementById('autoEmbed').checked;
  localStorage.setItem('settings', JSON.stringify(settings));
  showToast('Settings saved!', 'success');
}

// ── Status ─────────────────────────────────────────────────────
function updateStatus(state, text) {
  const indicator = document.getElementById('status-indicator');
  indicator.className = state;
  indicator.querySelector('span').textContent = text;
}

// ── Sidebar Toggle ─────────────────────────────────────────────
function setupSidebar() {
  document.getElementById('sidebarToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('collapsed');
  });
}

// ── Navigation ─────────────────────────────────────────────────
function setupNavigation() {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const viewName = btn.dataset.view;

      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
      document.getElementById(`view-${viewName}`).classList.add('active');

      if (viewName === 'notes') loadNotes();
    });
  });
}

// ── Right Panel Tabs ───────────────────────────────────────────
function setupRightTabs() {
  document.querySelectorAll('.right-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      // Update tab buttons
      document.querySelectorAll('.right-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');

      // Update tab contents - only use classes, no inline style
      document.querySelectorAll('.right-tab-content').forEach((c) => {
        c.classList.remove('active');
      });
      const target = document.getElementById(`tab-${tab.dataset.tab}`);
      if (target) {
        target.classList.add('active');
      }

      // Re-render PDF after tab switch to maintain layout
      if (pdfDoc) {
        setTimeout(() => renderPage(currentPage), 50);
      }
    });
  });
}

// ── PDF Viewer ─────────────────────────────────────────────────
let pdfDoc = null;
let currentPage = 1;
let pdfScale = 1.0;
let currentSlideText = ''; // extracted text from current PDF page
let allSlidesText = {}; // { pageNum: text } for all pages

function setupPdfViewer() {
  const loadBtn = document.getElementById('loadPdfBtn');
  const fileInput = document.getElementById('pdfFileInput');
  const prevBtn = document.getElementById('prevPageBtn');
  const nextBtn = document.getElementById('nextPageBtn');
  const zoomInBtn = document.getElementById('zoomInBtn');
  const zoomOutBtn = document.getElementById('zoomOutBtn');

  loadBtn.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const arrayBuffer = await file.arrayBuffer();
    await loadPdfFromData(arrayBuffer);

    // Attach PDF to current note with extracted text
    const courseId = getCurrentCourseId();
    if (currentNoteId && courseId && file.path) {
      await window.electronAPI.attachPdf({
        courseId,
        noteId: currentNoteId,
        pdfSourcePath: file.path,
        totalPages: pdfDoc.numPages,
        slideTexts: allSlidesText,
      });
      showToast('PDF attached to note', 'success');
    }
  });
}

async function loadPdfFromPath(filePath) {
  try {
    const result = await window.electronAPI.getTranscript(filePath);
    if (!result.success) return;
    // For PDF, we need to read as binary
    const response = await fetch('file://' + filePath);
    const arrayBuffer = await response.arrayBuffer();
    await loadPdfFromData(arrayBuffer);
  } catch (e) {
    console.error('Failed to load PDF from path:', e);
  }
}

async function loadPdfFromData(arrayBuffer) {
    try {
      pdfDoc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      currentPage = 1;

      allSlidesText = {};
      showToast(`Extracting text from ${pdfDoc.numPages} pages...`, 'info');
      for (let i = 1; i <= pdfDoc.numPages; i++) {
        try {
          const pg = await pdfDoc.getPage(i);
          const tc = await pg.getTextContent();
          allSlidesText[i] = tc.items.map(item => item.str).join(' ').trim();
        } catch {
          allSlidesText[i] = '';
        }
      }

      updatePdfControls();
      renderPage(currentPage);
      showToast(`PDF loaded: ${pdfDoc.numPages} pages`, 'success');
    } catch (err) {
      showToast('Failed to load PDF', 'error');
      console.error(err);
    }
}

function setupPdfNavigation() {
  const prevBtn = document.getElementById('prevPageBtn');
  const nextBtn = document.getElementById('nextPageBtn');
  const zoomInBtn = document.getElementById('zoomInBtn');
  const zoomOutBtn = document.getElementById('zoomOutBtn');

  prevBtn.addEventListener('click', () => {
    if (currentPage > 1) {
      onSlideChange(currentPage - 1);
      currentPage--;
      renderPage(currentPage);
      updatePdfControls();
    }
  });

  nextBtn.addEventListener('click', () => {
    if (pdfDoc && currentPage < pdfDoc.numPages) {
      onSlideChange(currentPage + 1);
      currentPage++;
      renderPage(currentPage);
      updatePdfControls();
    }
  });

  zoomInBtn.addEventListener('click', () => {
    pdfScale = Math.min(pdfScale + 0.25, 3.0);
    renderPage(currentPage);
    document.getElementById('zoomLevel').textContent = Math.round(pdfScale * 100) + '%';
  });

  zoomOutBtn.addEventListener('click', () => {
    pdfScale = Math.max(pdfScale - 0.25, 0.25);
    renderPage(currentPage);
    document.getElementById('zoomLevel').textContent = Math.round(pdfScale * 100) + '%';
  });

  // Left/Right arrow keys to navigate PDF
  document.addEventListener('keydown', (e) => {
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;
    if (!pdfDoc) return;

    if (e.key === 'ArrowLeft' && currentPage > 1) {
      onSlideChange(currentPage - 1);
      currentPage--;
      renderPage(currentPage);
      updatePdfControls();
    } else if (e.key === 'ArrowRight' && currentPage < pdfDoc.numPages) {
      onSlideChange(currentPage + 1);
      currentPage++;
      renderPage(currentPage);
      updatePdfControls();
    }
  });
}

async function renderPage(pageNum) {
  if (!pdfDoc) return;

  const page = await pdfDoc.getPage(pageNum);
  const canvas = document.getElementById('pdfCanvas');
  const ctx = canvas.getContext('2d');

  // Fit to container (both width and height, maintain aspect ratio)
  const container = document.getElementById('pdfContainer');
  const containerWidth = container.clientWidth - 32;
  const containerHeight = container.clientHeight - 32;

  const unscaledViewport = page.getViewport({ scale: 1 });
  const fitScaleW = containerWidth / unscaledViewport.width;
  const fitScaleH = containerHeight / unscaledViewport.height;
  const fitScale = Math.min(fitScaleW, fitScaleH); // fit within both dimensions
  const finalScale = fitScale * pdfScale;
  const viewport = page.getViewport({ scale: finalScale });

  // High DPI rendering for sharp PDF
  const dpr = window.devicePixelRatio || 1;
  canvas.width = viewport.width * dpr;
  canvas.height = viewport.height * dpr;
  canvas.style.width = viewport.width + 'px';
  canvas.style.height = viewport.height + 'px';
  ctx.scale(dpr, dpr);

  canvas.style.display = 'block';
  document.getElementById('pdfPlaceholder').style.display = 'none';

  await page.render({ canvasContext: ctx, viewport }).promise;

  // Extract text from this page for chat context
  try {
    const textContent = await page.getTextContent();
    currentSlideText = textContent.items.map(item => item.str).join(' ');
  } catch {
    currentSlideText = '';
  }

  // Update context bar if visible
  updateContextBar();
}

function updatePdfControls() {
  const prevBtn = document.getElementById('prevPageBtn');
  const nextBtn = document.getElementById('nextPageBtn');
  const pageInfo = document.getElementById('pageInfo');

  if (pdfDoc) {
    prevBtn.disabled = currentPage <= 1;
    nextBtn.disabled = currentPage >= pdfDoc.numPages;
    pageInfo.textContent = `${currentPage} / ${pdfDoc.numPages}`;
  }
}

// ── Chat (Session-based) ───────────────────────────────────────
let chatHistory = [];
let currentSessionId = null;

function setupChat() {
  document.getElementById('chatSendBtn').addEventListener('click', () => sendChatMessage());
  document.getElementById('chatInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendChatMessage();
  });

  // Provider/mode change
  document.getElementById('chatProvider').addEventListener('change', () => loadModelList());
  document.getElementById('chatMode').addEventListener('change', () => {
    const mode = document.getElementById('chatMode').value;
    if (mode === 'live') showToast('Live mode: fast models', 'info');
    else showToast('Review mode: thorough models', 'info');
  });
  document.getElementById('refreshModelsBtn').addEventListener('click', () => loadModelList());

  // ── Session controls ──
  document.getElementById('newSessionBtn').addEventListener('click', async () => {
    const courseId = getCurrentCourseId();
    if (!courseId || !currentNoteId) { showToast('Select a note first', 'error'); return; }

    const result = await window.electronAPI.createSession({ courseId, noteId: currentNoteId });
    if (result.success) {
      currentSessionId = result.session.id;
      chatHistory = [];
      await loadSessionList();
      document.getElementById('sessionSelect').value = currentSessionId;
      renderChatMessages([]);
      showToast('New session', 'success');
    }
  });

  document.getElementById('deleteSessionBtn').addEventListener('click', async () => {
    const courseId = getCurrentCourseId();
    if (!courseId || !currentNoteId || !currentSessionId) return;
    if (!confirm('Delete this session?')) return;

    await window.electronAPI.deleteSession({ courseId, noteId: currentNoteId, sessionId: currentSessionId });
    currentSessionId = null;
    chatHistory = [];
    await loadSessionList();
    renderChatMessages([]);
    showToast('Session deleted', 'info');
  });

  document.getElementById('sessionSelect').addEventListener('change', async (e) => {
    currentSessionId = e.target.value || null;
    if (!currentSessionId) { chatHistory = []; renderChatMessages([]); return; }

    const courseId = getCurrentCourseId();
    if (!courseId || !currentNoteId) return;

    const result = await window.electronAPI.getSession({
      courseId, noteId: currentNoteId, sessionId: currentSessionId,
    });
    if (result.success) {
      chatHistory = result.session.messages.filter(m => m.role !== 'system');
      renderChatMessages(result.session.messages);
    }
  });

  // OpenAI login (Settings page)
  document.getElementById('openaiLoginBtn').addEventListener('click', async () => {
    showToast('Opening browser for OpenAI login...', 'info');
    const result = await window.electronAPI.oauthStart('openai');
    if (result.success) {
      showToast('OpenAI login successful!', 'success');
      checkOpenAIAuth();
    } else {
      showToast(result.error || 'Login failed', 'error');
    }
  });

  checkOpenAIAuth();

  // Anthropic login (Settings page)
  let anthropicVerifier = null;

  document.getElementById('anthropicLoginBtn').addEventListener('click', async () => {
    const result = await window.electronAPI.oauthStart('anthropic');
    if (result.success) {
      anthropicVerifier = result.verifier;
      document.getElementById('anthropicCodeInput').style.display = 'flex';
      document.getElementById('anthropicStatus').textContent = 'Waiting for code...';
      document.getElementById('anthropicStatus').style.color = '#fbbf24';
      showToast('Browser opened. Login and paste the code.', 'info');
    }
  });

  document.getElementById('anthropicCodeSubmit').addEventListener('click', async () => {
    const code = document.getElementById('anthropicCode').value.trim();
    if (!code || !anthropicVerifier) {
      showToast('Enter the authorization code', 'error');
      return;
    }

    const result = await window.electronAPI.oauthExchange({
      provider: 'anthropic',
      code,
      verifier: anthropicVerifier,
    });

    if (result.success) {
      showToast('Anthropic login successful!', 'success');
      document.getElementById('anthropicCodeInput').style.display = 'none';
      document.getElementById('anthropicCode').value = '';
      anthropicVerifier = null;
      checkAnthropicAuth();
    } else {
      showToast(`Login failed: ${result.error}`, 'error');
    }
  });

  checkAnthropicAuth();

  // Initial model load
  loadModelList();
}

async function checkOpenAIAuth() {
  try {
    const result = await window.electronAPI.getAuth('openai');
    const statusEl = document.getElementById('openaiStatus');
    if (!statusEl) return;
    if (result.success) {
      const expires = new Date(result.expires).toLocaleString();
      statusEl.textContent = `Logged in (expires: ${expires})`;
      statusEl.style.color = '#34d399';
    } else {
      statusEl.textContent = result.error || 'Not logged in';
      statusEl.style.color = '#f87171';
    }
  } catch (e) {
    console.error('checkOpenAIAuth error:', e);
  }
}

async function checkAnthropicAuth() {
  try {
    const result = await window.electronAPI.getAuth('anthropic');
    const statusEl = document.getElementById('anthropicStatus');
    if (!statusEl) return;
    if (result.success) {
      const expires = new Date(result.expires).toLocaleString();
      statusEl.textContent = `Logged in (expires: ${expires})`;
      statusEl.style.color = '#34d399';
    } else {
      statusEl.textContent = result.error || 'Not logged in';
      statusEl.style.color = '#f87171';
    }
  } catch (e) {
    console.error('checkAnthropicAuth error:', e);
  }
}

async function loadModelList() {
  const provider = document.getElementById('chatProvider').value;
  const modelSelect = document.getElementById('chatModel');
  modelSelect.innerHTML = '';

  if (provider === 'ollama') {
    const result = await window.electronAPI.listOllamaModels();
    if (result.success && result.models.length > 0) {
      result.models.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        modelSelect.appendChild(opt);
      });
    } else {
      modelSelect.innerHTML = '<option value="">Ollama not running</option>';
    }
  } else if (provider === 'openai-login') {
    [
      { id: 'gpt-5.4', label: 'GPT-5.4 (Recommended)' },
      { id: 'gpt-5.4-mini', label: 'GPT-5.4 Mini' },
      { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex' },
      { id: 'gpt-5.3-codex-spark', label: 'GPT-5.3 Codex Spark' },
      { id: 'gpt-5.2-codex', label: 'GPT-5.2 Codex' },
      { id: 'gpt-5.2', label: 'GPT-5.2' },
      { id: 'gpt-5.1-codex', label: 'GPT-5.1 Codex' },
      { id: 'gpt-5.1', label: 'GPT-5.1' },
    ].forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.label;
      modelSelect.appendChild(opt);
    });
  } else if (provider === 'openai-key') {
    ['gpt-4o-mini', 'gpt-4o', 'o4-mini', 'o3'].forEach(m => {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      modelSelect.appendChild(opt);
    });
  } else if (provider === 'anthropic') {
    [
      { id: 'claude-haiku-4-5-20251001', label: 'Claude Haiku 4.5' },
      { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
      { id: 'claude-opus-4-6', label: 'Claude Opus 4.6' },
    ].forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.label;
      modelSelect.appendChild(opt);
    });
  }
}

function getSlideContext() {
  let slideNum = currentPage || null;

  if (!pdfDoc || !currentPage || Object.keys(allSlidesText).length === 0) {
    return { slideNum: null, slideText: '' };
  }

  // Build context: all slides as overview, current slide emphasized
  let parts = [];
  parts.push(`=== LECTURE SLIDES (Total: ${pdfDoc.numPages} pages) ===`);
  parts.push(`>>> CURRENTLY VIEWING: Slide ${currentPage} <<<\n`);

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const text = allSlidesText[i] || '(no text)';
    if (i === currentPage) {
      parts.push(`--- [CURRENT SLIDE ${i}] ---`);
      parts.push(text.slice(0, 1500));
      parts.push(`--- [END CURRENT SLIDE] ---\n`);
    } else {
      // Summarize other slides briefly
      parts.push(`[Slide ${i}] ${text.slice(0, 200)}`);
    }
  }

  return { slideNum, slideText: parts.join('\n') };
}

function getTranscriptContext() {
  const el = document.getElementById('liveTranscript');
  const text = el ? el.innerText.trim() : '';
  return text.slice(-3000);
}

function updateContextBar() {
  try {
    const slide = getSlideContext();
    const transcript = getTranscriptContext();

    document.getElementById('slideContextInfo').textContent =
      slide.slideNum ? `Slide ${slide.slideNum}/${pdfDoc?.numPages || '?'}` : 'No PDF';
    document.getElementById('transcriptContextInfo').textContent =
      `Transcript: ${transcript.length} chars`;
  } catch {}
}

function buildSystemPrompt() {
  const mode = document.getElementById('chatMode').value;
  const slide = getSlideContext();
  const transcript = getTranscriptContext();

  if (mode === 'live') {
    // Live mode: fast, concise, follow along
    let prompt = `You are a real-time lecture assistant. The student is currently in class.
Be very concise and quick. Focus on the CURRENT SLIDE. Help the student understand what's being explained right now.
Do not give long explanations unless asked. Respond in the same language as the question.\n`;

    if (slide.slideText) prompt += `\n${slide.slideText}\n`;
    if (transcript) prompt += `\nLive transcript (last few minutes):\n${transcript}\n`;
    return prompt;

  } else {
    // Review mode: thorough, deep, reference all slides
    let prompt = `You are a thorough study assistant helping a student review lecture material.
You have access to ALL slides and their transcripts. Give detailed explanations, examples, and connections between concepts.
Reference specific slide numbers when relevant. Respond in the same language as the question.\n`;

    if (slide.slideText) prompt += `\n${slide.slideText}\n`;
    if (transcript) prompt += `\nTranscript context:\n${transcript}\n`;
    return prompt;
  }
}

async function sendChatMessage() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text) return;

  const courseId = getCurrentCourseId();

  // Auto-create session if none selected
  if (!currentSessionId && courseId && currentNoteId) {
    const result = await window.electronAPI.createSession({ courseId, noteId: currentNoteId });
    if (result.success) {
      currentSessionId = result.session.id;
      await loadSessionList();
      document.getElementById('sessionSelect').value = currentSessionId;
    }
  }

  const container = document.getElementById('chatMessages');
  const sendBtn = document.getElementById('chatSendBtn');
  const provider = document.getElementById('chatProvider').value;
  const model = document.getElementById('chatModel').value;

  if (!model) {
    showToast('No model selected', 'error');
    return;
  }

  updateContextBar();

  // User message
  container.innerHTML += `<div class="chat-msg user fade-in">${escapeHtml(text)}</div>`;
  input.value = '';
  sendBtn.disabled = true;
  container.scrollTop = container.scrollHeight;

  chatHistory.push({ role: 'user', content: text });

  const messages = [
    { role: 'system', content: buildSystemPrompt() },
    ...chatHistory.slice(-10),
  ];

  const msgId = 'msg-' + Date.now();
  container.innerHTML += `<div class="chat-msg assistant fade-in" id="${msgId}"><span class="text-gray-500">Thinking...</span></div>`;
  container.scrollTop = container.scrollHeight;

  try {
    if (provider === 'ollama') {
      await streamOllama(messages, model, msgId);
    } else if (provider === 'openai-key') {
      await streamOpenAI(messages, model, msgId, settings.openaiKey);
    } else if (provider === 'openai-login') {
      console.log('Using OpenAI Codex provider...');
      const authResult = await window.electronAPI.getAuth('openai');
      if (!authResult.success) throw new Error('Not logged in to OpenAI. Go to Settings > Login.');
      await callOpenAICodex(messages, model, msgId, authResult.accessToken);
    } else if (provider === 'anthropic') {
      console.log('Using Anthropic provider, getting auth...');
      const authResult = await window.electronAPI.getAuth('anthropic');
      console.log('Auth result:', authResult.success, authResult.error);
      if (!authResult.success) throw new Error('Not logged in to Claude. Go to Settings > Login.');
      console.log('Calling Anthropic with model:', model);
      await callAnthropic(messages, model, msgId, authResult.accessToken);
    }
  } catch (error) {
    const msgEl = document.getElementById(msgId);
    if (msgEl) {
      msgEl.innerHTML = `<span class="text-red-400">Error: ${escapeHtml(error.message)}</span>`;
    }
  }

  sendBtn.disabled = false;
  input.focus();

  // Auto-save session
  await saveCurrentSession();
}

async function saveCurrentSession() {
  const courseId = getCurrentCourseId();
  if (!courseId || !currentNoteId || !currentSessionId) return;

  await window.electronAPI.saveSessionMessages({
    courseId,
    noteId: currentNoteId,
    sessionId: currentSessionId,
    messages: chatHistory,
  });
}

async function loadSessionList() {
  const courseId = getCurrentCourseId();
  const select = document.getElementById('sessionSelect');
  select.innerHTML = '<option value="">-- Session --</option>';

  if (!courseId || !currentNoteId) return;

  const sessions = await window.electronAPI.listSessions({ courseId, noteId: currentNoteId });
  sessions.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.id;
    const date = new Date(s.updatedAt).toLocaleString('ko-KR', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
    const msgCount = (s.messages || []).length;
    opt.textContent = `${s.title || date} (${msgCount} msgs)`;
    select.appendChild(opt);
  });

  // Auto-select current session
  if (currentSessionId) {
    select.value = currentSessionId;
  }
}

function renderChatMessages(messages) {
  const container = document.getElementById('chatMessages');
  if (!messages || messages.length === 0) {
    container.innerHTML = '<div class="text-xs text-gray-500 text-center py-4">Start a conversation. Sessions are saved automatically.</div>';
    return;
  }

  let html = '';
  for (const msg of messages) {
    if (msg.role === 'system') continue;
    if (msg.role === 'user') {
      html += `<div class="chat-msg user">${escapeHtml(msg.content)}</div>`;
    } else {
      html += `<div class="chat-msg assistant">${renderMarkdown(msg.content)}</div>`;
    }
  }
  container.innerHTML = html;
  container.scrollTop = container.scrollHeight;
}

async function streamOllama(messages, model, msgId) {
  const msgEl = document.getElementById(msgId);
  const container = document.getElementById('chatMessages');

  // Use IPC to call Ollama through main process (avoids sandbox issues)
  const result = await window.electronAPI.ollamaChat({ model, messages });

  if (result.success) {
    msgEl.innerHTML = renderMarkdown(result.content);
    chatHistory.push({ role: 'assistant', content: result.content });
  } else {
    msgEl.innerHTML = `<span class="text-red-400">Error: ${escapeHtml(result.error)}</span>`;
  }

  container.scrollTop = container.scrollHeight;
}

async function streamOpenAI(messages, model, msgId, apiKey) {
  if (!apiKey) throw new Error('No API key or OAuth token available. Check Settings.');

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, messages, stream: true }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`OpenAI error: ${err}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullResponse = '';
  const msgEl = document.getElementById(msgId);
  const container = document.getElementById('chatMessages');

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    for (const line of decoder.decode(value).split('\n')) {
      if (line.startsWith('data: ') && line !== 'data: [DONE]') {
        try {
          const json = JSON.parse(line.slice(6));
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) {
            fullResponse += delta;
            msgEl.innerHTML = renderMarkdown(fullResponse);
            container.scrollTop = container.scrollHeight;
          }
        } catch {}
      }
    }
  }

  chatHistory.push({ role: 'assistant', content: fullResponse });
}

async function callOpenAICodex(messages, model, msgId, accessToken) {
  const msgEl = document.getElementById(msgId);
  const container = document.getElementById('chatMessages');

  const result = await window.electronAPI.ollamaChat({
    _provider: 'openai-codex',
    model,
    messages,
    accessToken,
  });

  if (result.success) {
    msgEl.innerHTML = renderMarkdown(result.content);
    chatHistory.push({ role: 'assistant', content: result.content });
  } else {
    msgEl.innerHTML = `<span class="text-red-400">Error: ${escapeHtml(result.error)}</span>`;
  }

  container.scrollTop = container.scrollHeight;
}

async function callAnthropic(messages, model, msgId, accessToken) {
  const msgEl = document.getElementById(msgId);
  const container = document.getElementById('chatMessages');

  // Call via main process to avoid CORS
  const result = await window.electronAPI.ollamaChat({
    _provider: 'anthropic',
    model,
    messages,
    accessToken,
  });

  if (result.success) {
    msgEl.innerHTML = renderMarkdown(result.content);
    chatHistory.push({ role: 'assistant', content: result.content });
  } else {
    msgEl.innerHTML = `<span class="text-red-400">Error: ${escapeHtml(result.error)}</span>`;
  }

  container.scrollTop = container.scrollHeight;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function renderMarkdown(text) {
  if (typeof marked !== 'undefined') {
    return marked.parse(text);
  }
  return escapeHtml(text);
}

// ── Notes ──────────────────────────────────────────────────────
async function populateNoteDropdown() {
  const courses = await window.electronAPI.listCourses();
  const select = document.getElementById('noteSelect');
  select.innerHTML = '<option value="">-- Select Note --</option>';

  for (const course of courses) {
    const notes = await window.electronAPI.listNotes(course.id);
    for (const note of notes) {
      const opt = document.createElement('option');
      opt.value = note.id;
      opt.dataset.course = course.id;
      opt.textContent = `[${course.name}] ${note.title}`;
      select.appendChild(opt);
    }
  }
}

function setupNoteActions() {
  // Create course
  document.getElementById('createCourseBtn')?.addEventListener('click', async () => {
    const id = document.getElementById('newCourseId').value.trim();
    const name = document.getElementById('newCourseName').value.trim();
    if (!id) { showToast('Enter a course ID', 'error'); return; }

    const result = await window.electronAPI.createCourse({ id, name: name || id });
    if (result.success) {
      showToast(`Course "${id}" created!`, 'success');
      document.getElementById('newCourseId').value = '';
      document.getElementById('newCourseName').value = '';
      loadNotes();
      populateNoteDropdown();
    } else {
      showToast(result.error, 'error');
    }
  });

  // Create note
  document.getElementById('createNoteBtn').addEventListener('click', async () => {
    const courseId = document.getElementById('noteCourseSelect').value;
    const title = document.getElementById('newNoteTitle').value.trim();
    if (!courseId) { showToast('Select a course first', 'error'); return; }
    if (!title) { showToast('Enter a note title', 'error'); return; }

    const result = await window.electronAPI.createNote({ courseId, title });
    if (result.success) {
      showToast(`Note "${title}" created!`, 'success');
      document.getElementById('newNoteTitle').value = '';
      loadNotes();
      populateNoteDropdown();
    } else {
      showToast(result.error, 'error');
    }
  });

  // Note selection in Record view
  document.getElementById('noteSelect').addEventListener('change', async (e) => {
    const selected = e.target.selectedOptions[0];
    currentNoteId = e.target.value || null;
    const courseId = selected?.dataset.course || null;

    if (currentNoteId && courseId) {
      const result = await window.electronAPI.getNote({ courseId, noteId: currentNoteId });
      if (result.success && result.note.pdfPath) {
        await loadPdfFromPath(result.note.pdfPath);
      }
      if (result.success) {
        // Load existing slide markers
        if (result.note.slides) {
          slides = result.note.slides.filter(s => s.transcript).map(s => ({
            slide: s.page,
            timestamp: s.startTime || '',
          }));
          updateSlidesList();
        }
        // Display recordings in transcript panel
        displayNoteRecordings(result.note);
        // Load chat sessions
        currentSessionId = null;
        chatHistory = [];
        await loadSessionList();
        renderChatMessages([]);

        // Re-render PDF after layout settles
        if (pdfDoc) {
          setTimeout(() => renderPage(currentPage), 100);
        }
      }
    }
  });
}

// ── Recording ──────────────────────────────────────────────────
function setupRecording() {
  const startBtn = document.getElementById('startBtn');
  const stopBtn = document.getElementById('stopBtn');
  const markSlideBtn = document.getElementById('markSlideBtn');

  // Import file button
  document.getElementById('importFileBtn').addEventListener('click', async () => {
    if (!currentNoteId) {
      showToast('Select a note first', 'error');
      return;
    }

    const courseId = document.getElementById('noteSelect').selectedOptions[0]?.dataset.course;
    if (!courseId) {
      showToast('Select a note first', 'error');
      return;
    }

    const dialogResult = await window.electronAPI.openFileDialog({});
    if (!dialogResult.success) return;

    const result = await window.electronAPI.importFile({
      courseId,
      noteId: currentNoteId,
      filePath: dialogResult.filePath,
      type: dialogResult.type,
    });

    if (result.success) {
      showToast(`Imported ${dialogResult.fileName} (${dialogResult.type})`, 'success');

      // Reload note to get updated recordings
      const noteResult = await window.electronAPI.getNote({ courseId, noteId: currentNoteId });
      if (noteResult.success) {
        displayNoteRecordings(noteResult.note);
      }
    } else {
      showToast(`Import failed: ${result.error}`, 'error');
    }
  });

  startBtn.addEventListener('click', async () => {
    const noteSelect = document.getElementById('noteSelect');
    const noteId = noteSelect.value;
    const courseId = noteSelect.selectedOptions[0]?.dataset.course;
    const language = document.getElementById('language').value;
    const inputSource = document.getElementById('inputSource').value;

    if (!noteId || !courseId) {
      showToast('Please select a note first', 'error');
      return;
    }

    currentNoteId = noteId;
    showToast('Starting recording...', 'info');

    try {
      const result = await window.electronAPI.startNoteRecording({
        courseId, noteId, language, inputSource, startSlide: currentPage || 1,
      });
      console.log('Recording result:', result);

      if (result.success) {
        isRecording = true;
        currentRecordingId = result.recordingId;
        startBtn.disabled = true;
        stopBtn.disabled = false;
        updateStatus('recording', 'Recording...');
        document.getElementById('recIndicator').textContent = 'Recording...';
        document.getElementById('recIndicator').style.color = '#ef4444';
        showToast('Recording started!', 'success');
        slides = [];
        updateSlidesList();

        // Initialize slide tracking
        slideStartTime = new Date().toISOString();
        transcriptSinceSlide = '';
        lastTranscriptLength = 0;

        // Switch to live transcript tab
        document.querySelectorAll('.right-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.right-tab-content').forEach(c => c.classList.remove('active'));
        document.getElementById('tab-live')?.classList.add('active');
        document.querySelector('.right-tab[data-tab="recordings"]')?.classList.add('active');
      } else {
        showToast(`Failed: ${result.error}`, 'error');
      }
    } catch (error) {
      showToast(`Error: ${error.message}`, 'error');
    }
  });

  stopBtn.addEventListener('click', async () => {
    // Save last slide's transcript before stopping
    const courseId = getCurrentCourseId();
    if (currentNoteId && courseId && transcriptSinceSlide.trim()) {
      await window.electronAPI.updateSlideTranscript({
        courseId,
        noteId: currentNoteId,
        page: currentPage,
        transcript: transcriptSinceSlide.trim(),
        startTime: slideStartTime,
        endTime: new Date().toISOString(),
      });
      transcriptSinceSlide = '';
    }

    const result = await window.electronAPI.stopRecording();
    if (result.success) {
      isRecording = false;
      currentRecordingId = null;
      startBtn.disabled = false;
      stopBtn.disabled = true;
      updateStatus('ready', 'Ready');
      document.getElementById('recIndicator').textContent = '';
      showToast('Recording stopped! Slide transcripts saved.', 'info');
    }
  });
}

function getCurrentCourseId() {
  const sel = document.getElementById('noteSelect');
  return sel.selectedOptions[0]?.dataset.course || null;
}

async function onSlideChange(newPage) {
  const now = new Date().toISOString();
  const courseId = getCurrentCourseId();

  // Save accumulated transcript to the PREVIOUS slide
  if (currentNoteId && courseId && isRecording && currentPage !== newPage) {
    const prevPage = currentPage;
    if (transcriptSinceSlide.trim()) {
      await window.electronAPI.updateSlideTranscript({
        courseId,
        noteId: currentNoteId,
        page: prevPage,
        transcript: transcriptSinceSlide.trim(),
        startTime: slideStartTime,
        endTime: now,
      });
    }

    // Add slide marker to recording
    if (currentRecordingId) {
      await window.electronAPI.addSlideMarker({
        courseId,
        noteId: currentNoteId,
        recordingId: currentRecordingId,
        slideNumber: newPage,
      });
    }
    // Reset for new slide
    transcriptSinceSlide = '';
    slideStartTime = now;

    // Also add to visual list
    slides.push({ slide: newPage, timestamp: now });
    updateSlidesList();
  }

  // If not recording but note is selected, still track for review
  if (currentNoteId && !isRecording && !slideStartTime) {
    slideStartTime = now;
  }
}

function updateSlidesList() {
  const container = document.getElementById('slidesList');
  if (slides.length === 0) {
    container.innerHTML = '<p class="text-xs text-gray-500">No slides</p>';
    return;
  }
  container.innerHTML = slides.map((s) => {
    const time = new Date(s.timestamp).toLocaleTimeString('ko-KR', {
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    return `<div class="slide-item fade-in" data-slide="${s.slide}">
      <span class="slide-number">S${s.slide}</span>
      <span class="slide-time">${time}</span>
    </div>`;
  }).join('');

  // Click slide marker to navigate PDF
  container.querySelectorAll('.slide-item').forEach(el => {
    el.addEventListener('click', () => {
      const pg = parseInt(el.dataset.slide);
      if (pdfDoc && pg >= 1 && pg <= pdfDoc.numPages) {
        currentPage = pg;
        renderPage(currentPage);
        updatePdfControls();
      }
    });
  });
}

// ── Display recordings in Recordings panel ────────────────────
let currentNoteData = null;

async function displayNoteRecordings(note) {
  currentNoteData = note;
  const container = document.getElementById('recordingsPanel');

  if (!note.recordings || note.recordings.length === 0) {
    container.innerHTML = '<p style="color:#6b7280;font-size:12px;">No recordings yet. Start recording or import a file.</p>';
    displayNoteSegments(note);
    return;
  }

  let html = '';

  for (const rec of note.recordings) {
    const type = rec.type || 'live';
    const name = rec.originalName || rec.id;
    const date = rec.importedAt || rec.startedAt || '';
    const dateStr = date ? new Date(date).toLocaleString() : '';

    // Get transcript text
    let transcriptText = rec.content || '';
    if (!transcriptText && rec.transcriptFile) {
      try {
        const result = await window.electronAPI.getTranscript(rec.transcriptFile);
        if (result.success) transcriptText = result.content;
      } catch {}
    }

    html += `<div class="rec-card" data-rec-id="${rec.id}" style="margin-bottom:10px;padding:8px;background:#1f2937;border-radius:6px;border:1px solid #374151;">`;

    // Header
    html += `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">`;
    html += `<span style="color:#e5e7eb;font-size:12px;font-weight:bold;">${escapeHtml(name)}</span>`;
    html += `<span style="color:#6b7280;font-size:10px;">${type} | ${dateStr}</span>`;
    html += `</div>`;

    if (transcriptText && transcriptText !== '(transcribing...)') {
      // Text content
      html += `<div class="rec-text" style="color:#d1d5db;font-size:12px;line-height:1.7;white-space:pre-wrap;max-height:400px;overflow-y:auto;padding:6px;background:#111827;border-radius:4px;">${escapeHtml(transcriptText)}</div>`;

      // "Send to Notes" controls
      html += `<div style="margin-top:6px;display:flex;gap:4px;align-items:center;flex-wrap:wrap;">`;
      html += `<span style="color:#9ca3af;font-size:10px;">Send to notes as:</span>`;
      html += `<span style="color:#9ca3af;font-size:10px;">Slides</span>`;
      html += `<input type="number" class="input seg-from" value="1" min="1" style="width:40px;font-size:10px;padding:1px 3px;">`;
      html += `<span style="color:#9ca3af;font-size:10px;">-</span>`;
      html += `<input type="number" class="input seg-to" value="${note.totalPages || 1}" min="1" style="width:40px;font-size:10px;padding:1px 3px;">`;
      html += `<button class="btn btn-primary send-to-notes-btn text-xs" style="padding:2px 8px;font-size:10px;" data-rec-id="${rec.id}">Send</button>`;
      html += `<button class="btn btn-secondary send-all-btn text-xs" style="padding:2px 8px;font-size:10px;" data-rec-id="${rec.id}">All slides</button>`;
      html += `</div>`;
    } else if (rec.type === 'imported-audio') {
      html += `<div style="color:#fbbf24;font-size:11px;">Transcribing with Whisper...</div>`;
    }

    // Slide markers
    if (rec.slideMarkers && rec.slideMarkers.length > 0) {
      html += `<div style="color:#60a5fa;font-size:10px;margin-top:4px;">Slides: ${rec.slideMarkers.map(m => m.slide).join(', ')}</div>`;
    }

    html += `</div>`;
  }

  container.innerHTML = html;

  // "Send to Notes" button handlers
  container.querySelectorAll('.send-to-notes-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const card = btn.closest('.rec-card');
      const recId = btn.dataset.recId;
      const from = parseInt(card.querySelector('.seg-from').value) || 1;
      const to = parseInt(card.querySelector('.seg-to').value) || from;
      const textEl = card.querySelector('.rec-text');
      const text = textEl ? textEl.innerText : '';

      const courseId = getCurrentCourseId();
      if (!courseId || !currentNoteId) return;

      const result = await window.electronAPI.addSegment({
        courseId, noteId: currentNoteId,
        slideFrom: from, slideTo: to, text,
      });

      if (result.success) {
        showToast(`Added to notes (Slides ${from}-${to})`, 'success');
        const noteResult = await window.electronAPI.getNote({ courseId, noteId: currentNoteId });
        if (noteResult.success) displayNoteSegments(noteResult.note);
      }
    });
  });

  // "All slides" = whole transcript as one segment
  container.querySelectorAll('.send-all-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const card = btn.closest('.rec-card');
      const textEl = card.querySelector('.rec-text');
      const text = textEl ? textEl.innerText : '';

      const courseId = getCurrentCourseId();
      if (!courseId || !currentNoteId) return;

      const result = await window.electronAPI.addSegment({
        courseId, noteId: currentNoteId,
        slideFrom: 1, slideTo: note.totalPages || 999, text,
      });

      if (result.success) {
        showToast('Added full transcript to notes', 'success');
        const noteResult = await window.electronAPI.getNote({ courseId, noteId: currentNoteId });
        if (noteResult.success) displayNoteSegments(noteResult.note);
      }
    });
  });

  // Also update Notes panel
  displayNoteSegments(note);
}

// ── Display note segments (review panel) ──────────────────────
function displayNoteSegments(note) {
  const container = document.getElementById('notesSegments');
  const segments = note.segments || [];

  if (segments.length === 0) {
    container.innerHTML = '<p style="color:#6b7280;font-size:12px;">No segments yet. Record a lecture or send text from Recordings tab.</p>';
    return;
  }

  let html = '';

  for (const seg of segments) {
    const slideLabel = seg.slideFrom === seg.slideTo
      ? `Slide ${seg.slideFrom}`
      : `Slides ${seg.slideFrom}-${seg.slideTo}`;

    html += `<div class="note-segment" data-seg-id="${seg.id}" style="margin-bottom:10px;border-radius:6px;border:1px solid #374151;overflow:hidden;">`;

    // Header bar
    html += `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 8px;background:#1e293b;cursor:pointer;" class="seg-header">`;
    html += `<span style="color:#60a5fa;font-size:12px;font-weight:bold;">${slideLabel}</span>`;
    html += `<div style="display:flex;gap:4px;">`;
    html += `<button class="seg-goto-btn btn btn-secondary" style="padding:1px 6px;font-size:10px;" data-page="${seg.slideFrom}">Go to slide</button>`;
    html += `<button class="seg-delete-btn" style="color:#6b7280;font-size:12px;cursor:pointer;background:none;border:none;" data-seg-id="${seg.id}">&times;</button>`;
    html += `</div></div>`;

    // Text content (editable)
    html += `<div class="seg-text" contenteditable="true" data-seg-id="${seg.id}" style="padding:8px;background:#111827;color:#e5e7eb;font-size:12px;line-height:1.7;min-height:40px;max-height:250px;overflow-y:auto;outline:none;white-space:pre-wrap;">${escapeHtml(seg.text)}</div>`;

    html += `</div>`;
  }

  container.innerHTML = html;

  // Go to slide
  container.querySelectorAll('.seg-goto-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pg = parseInt(btn.dataset.page);
      if (pdfDoc && pg >= 1 && pg <= pdfDoc.numPages) {
        currentPage = pg;
        renderPage(currentPage);
        updatePdfControls();
      }
    });
  });

  // Delete segment
  container.querySelectorAll('.seg-delete-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const courseId = getCurrentCourseId();
      if (!courseId || !currentNoteId) return;

      await window.electronAPI.deleteSegment({
        courseId, noteId: currentNoteId, segmentId: btn.dataset.segId,
      });
      showToast('Segment deleted', 'info');
      const noteResult = await window.electronAPI.getNote({ courseId, noteId: currentNoteId });
      if (noteResult.success) displayNoteSegments(noteResult.note);
    });
  });

  // Auto-save on edit (debounced)
  container.querySelectorAll('.seg-text').forEach(el => {
    let saveTimer = null;
    el.addEventListener('input', () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(async () => {
        const courseId = getCurrentCourseId();
        if (!courseId || !currentNoteId) return;
        await window.electronAPI.updateSegment({
          courseId, noteId: currentNoteId,
          segmentId: el.dataset.segId,
          text: el.innerText,
        });
      }, 1000);
    });
  });
}

// ── Manual segment add button ─────────────────────────────────
function setupSegmentControls() {
  document.getElementById('addSegmentBtn')?.addEventListener('click', async () => {
    const courseId = getCurrentCourseId();
    if (!courseId || !currentNoteId) {
      showToast('Select a note first', 'error');
      return;
    }

    const from = parseInt(document.getElementById('segSlideFrom').value) || 1;
    const to = parseInt(document.getElementById('segSlideTo').value) || from;

    const result = await window.electronAPI.addSegment({
      courseId, noteId: currentNoteId,
      slideFrom: from, slideTo: to, text: '',
    });

    if (result.success) {
      showToast(`Segment added (Slides ${from}-${to})`, 'success');
      const noteResult = await window.electronAPI.getNote({ courseId, noteId: currentNoteId });
      if (noteResult.success) displayNoteSegments(noteResult.note);
    }
  });
}

// ── Transcript Listener ────────────────────────────────────────
function setupTranscriptListener() {
  window.electronAPI.onTranscriptUpdate((content) => {
    const container = document.getElementById('liveTranscript');
    if (!content || !content.trim()) return;

    // Detect new text and accumulate for current slide
    if (content.length > lastTranscriptLength) {
      const newText = content.substring(lastTranscriptLength);
      transcriptSinceSlide += newText;
    }
    lastTranscriptLength = content.length;

    container.innerHTML = `<div style="color: #e5e7eb; line-height: 1.8; white-space: pre-wrap; font-family: monospace;">${content}</div>`;
    container.scrollTop = container.scrollHeight;
    requestAnimationFrame(() => { container.scrollTop = container.scrollHeight; });
    setTimeout(() => { container.scrollTop = container.scrollHeight; }, 100);
  });

  window.electronAPI.onRecordingLog((log) => {
    console.log('Recording log:', log);
  });

  window.electronAPI.onRecordingError((error) => {
    console.error('Recording error:', error);
    showToast(`Recording error`, 'error');
  });

  window.electronAPI.onTranscriptionComplete(async (data) => {
    showToast('Transcription complete!', 'success');
    // Reload note to show transcript
    if (currentNoteId && data.courseId) {
      const result = await window.electronAPI.getNote({ courseId: data.courseId, noteId: currentNoteId });
      if (result.success) displayNoteRecordings(result.note);
    }
  });

  window.electronAPI.onRecordingStopped(() => {
    isRecording = false;
    document.getElementById('startBtn').disabled = false;
    document.getElementById('stopBtn').disabled = true;
    document.getElementById('markSlideBtn').disabled = true;
    updateStatus('ready', 'Ready');
    showToast('Recording stopped', 'info');
  });
}

// ── Notes List ─────────────────────────────────────────────────
async function loadNotes() {
  const container = document.getElementById('notesList');
  const courseSelect = document.getElementById('noteCourseSelect');
  container.innerHTML = '<p class="text-gray-500">Loading...</p>';

  const courses = await window.electronAPI.listCourses();

  // Populate course dropdown in Notes view
  courseSelect.innerHTML = '<option value="">-- Course --</option>';
  courses.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = `${c.name} (${c.id})`;
    courseSelect.appendChild(opt);
  });

  if (courses.length === 0) {
    container.innerHTML = `
      <div class="text-center py-12">
        <p class="text-gray-400 text-lg mb-4">No courses yet</p>
        <p class="text-gray-500 text-sm">Create a course above to get started!</p>
      </div>`;
    return;
  }

  let html = '';
  for (const course of courses) {
    const notes = await window.electronAPI.listNotes(course.id);

    html += `<div class="mb-4">
      <div class="flex items-center justify-between mb-2">
        <h3 class="text-lg font-semibold">${course.name}
          <span class="text-sm text-gray-400 font-normal ml-1">${course.id}</span>
          <span class="text-xs text-gray-500 font-normal ml-2">${notes.length} notes</span>
        </h3>
        <button class="delete-course-btn text-xs text-gray-500 hover:text-red-400"
                data-course-id="${course.id}">Delete course</button>
      </div>`;

    if (notes.length === 0) {
      html += `<p class="text-xs text-gray-500 ml-2 mb-2">No notes yet</p>`;
    } else {
      html += `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">`;
      for (const note of notes) {
        const date = new Date(note.createdAt).toLocaleDateString();
        const recCount = (note.recordings || []).length;
        const hasSlides = !!note.pdfPath;

        html += `
          <div class="lecture-card" data-note-id="${note.id}" data-course-id="${course.id}">
            <div class="flex justify-between items-start">
              <div>
                <h4 class="font-semibold text-sm">${note.title}</h4>
                <div class="meta mt-1" style="font-size:11px;">
                  <span>${date}</span>
                  <span>${recCount} rec</span>
                  ${hasSlides ? '<span>PDF</span>' : ''}
                </div>
              </div>
              <button class="delete-note-btn text-gray-500 hover:text-red-400 text-xs px-1"
                      data-note-id="${note.id}" data-course-id="${course.id}">X</button>
            </div>
          </div>`;
      }
      html += `</div>`;
    }
    html += `</div><hr class="border-gray-700 mb-3">`;
  }

  container.innerHTML = html;

  // Click note → open in Record view
  container.querySelectorAll('.lecture-card').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.classList.contains('delete-note-btn')) return;
      const noteId = card.dataset.noteId;
      const courseId = card.dataset.courseId;

      document.querySelector('[data-view="record"]').click();

      // Find and select the right option in noteSelect
      const noteSelect = document.getElementById('noteSelect');
      for (const opt of noteSelect.options) {
        if (opt.value === noteId && opt.dataset.course === courseId) {
          noteSelect.value = noteId;
          // Delay change event so layout settles after view switch
          setTimeout(() => noteSelect.dispatchEvent(new Event('change')), 50);
          break;
        }
      }
      showToast('Note selected', 'info');
    });
  });

  // Delete note
  container.querySelectorAll('.delete-note-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Delete this note?')) return;
      const result = await window.electronAPI.deleteNote({
        courseId: btn.dataset.courseId,
        noteId: btn.dataset.noteId,
      });
      if (result.success) { showToast('Deleted', 'success'); loadNotes(); populateNoteDropdown(); }
      else showToast(result.error, 'error');
    });
  });

  // Delete course
  container.querySelectorAll('.delete-course-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this course and all notes?')) return;
      const result = await window.electronAPI.deleteCourse(btn.dataset.courseId);
      if (result.success) { showToast('Deleted', 'success'); loadNotes(); populateNoteDropdown(); }
      else showToast(result.error, 'error');
    });
  });
}

// ── Search ─────────────────────────────────────────────────────
function setupSearch() {
  document.getElementById('searchBtn').addEventListener('click', async () => {
    const query = document.getElementById('searchQuery').value.trim();
    if (!query) {
      showToast('Enter a search query', 'error');
      return;
    }
    performSearch(query);
  });

  document.getElementById('searchQuery').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') document.getElementById('searchBtn').click();
  });
}

async function performSearch(query) {
  const container = document.getElementById('searchResults');
  container.innerHTML = '<p class="text-gray-500">Searching...</p>';

  try {
    const result = await window.electronAPI.semanticSearch({
      query,
      transcriptPath: '',
      topK: 5,
    });

    if (result.success) {
      container.innerHTML = `<pre style="color: #e5e7eb; white-space: pre-wrap;">${result.results}</pre>`;
    } else {
      container.innerHTML = `<p class="text-red-400">${result.error}</p>`;
    }
  } catch (error) {
    container.innerHTML = `<p class="text-red-400">Error: ${error.message}</p>`;
  }
}

// ── Settings ───────────────────────────────────────────────────
function setupSettings() {
  document.getElementById('saveSettings').addEventListener('click', saveSettings);
}

// ── Init ───────────────────────────────────────────────────────
async function init() {
  loadSettings();
  setupSidebar();
  setupNavigation();
  setupRightTabs();
  setupPdfViewer();
  setupPdfNavigation();
  setupChat();
  setupNoteActions();
  setupSegmentControls();
  setupRecording();
  setupTranscriptListener();
  setupSearch();
  setupSettings();
  updateStatus('ready', 'Ready');

  await populateNoteDropdown();

  console.log('Alt Live Lecture initialized!');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
