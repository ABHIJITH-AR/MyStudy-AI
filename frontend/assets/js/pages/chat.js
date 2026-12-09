import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, markdown, toast, openModal, confirmDialog, timeAgo } from '../ui.js';

const { page } = await mount({ title: 'AI Study Assistant', subtitle: 'Ask anything from your syllabus' });

const state = { conversations: [], conversation: null, sending: false, file: null, previewUrl: '' };
const SUGGESTIONS = [
  'Explain the difference between a process and a thread.',
  'Give me a 5-point summary of the OSI model.',
  'Solve: integrate x·e^x dx step by step.',
  'Create 5 viva questions on DBMS normalization.'
];

const MAX_ATTACHMENT_MB = 8;
const ATTACHMENT_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'];

const katexReady = (() => {
  if (window.katex) return Promise.resolve(true);
  return new Promise((resolve) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/vendor/katex/katex.min.css';
    document.head.appendChild(css);
    const script = document.createElement('script');
    script.src = '/vendor/katex/katex.min.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
})();

const mathToHtml = (tex, displayMode) => {
  try {
    if (window.katex) {
      return window.katex.renderToString(tex, { displayMode, throwOnError: false, strict: 'ignore', trust: false });
    }
  } catch {
    // fall through to plain text
  }
  return `<code class="math-fallback">${escapeHtml(tex)}</code>`;
};

// Plain-text matrix shorthand -> LaTeX with square brackets.
// Supports: [1 2; 3 4]  |  [1, 2; 3, 4]  |  [[1,2],[3,4]]
const MATRIX_ENV_RE = /\\begin\{(matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|aligned|array|cases)\}[\s\S]*?\\end\{\1\}/g;
const looksLikeMatrixCell = (cell) => Boolean(cell) && /^[0-9A-Za-z+\-*/^_().,\s\\{}=|<>!]+$/.test(cell);

const toBmatrix = (rows) => {
  if (!rows || rows.length < 2) return '';
  const width = rows[0].length;
  if (width < 2 || rows.some((row) => row.length !== width)) return '';
  if (rows.some((row) => row.some((cell) => !looksLikeMatrixCell(cell)))) return '';
  return `\\begin{bmatrix} ${rows.map((row) => row.join(' & ')).join(' \\\\ ')} \\end{bmatrix}`;
};

const plainMatrixToTex = (line) => {
  const trimmed = line.trim();

  // [[1, 2], [3, 4]]
  let match = trimmed.match(/^\[\s*((?:\[[^[\]]+\]\s*,?\s*)+)\]$/);
  if (match) {
    const rows = [...match[1].matchAll(/\[([^[\]]+)\]/g)].map((row) => row[1].split(',').map((cell) => cell.trim()));
    const tex = toBmatrix(rows);
    if (tex) return tex;
  }

  // [1 2; 3 4] or [1, 2; 3, 4]
  match = trimmed.match(/^\[\s*([^[\]]+?;[^[\]]+?)\s*\]$/);
  if (match) {
    const rows = match[1]
      .split(';')
      .map((row) => (row.includes(',') ? row.split(',').map((cell) => cell.trim()) : row.trim().split(/\s+/)));
    const tex = toBmatrix(rows);
    if (tex) return tex;
  }

  return '';
};

// Render markdown while protecting LaTeX so matrices and equations become real KaTeX.
const renderRich = (text = '') => {
  const maths = [];
  const stash = (tex, display) => {
    maths.push({ tex, display });
    return `@@math${maths.length - 1}@@`;
  };

  let source = String(text).replace(/\r/g, '');

  // Convert plain bracket matrices outside fenced code blocks.
  source = source
    .split(/(```[\s\S]*?```)/g)
    .map((part) => {
      if (part.startsWith('```')) return part;
      return part
        .split('\n')
        .map((line) => {
          const tex = plainMatrixToTex(line);
          return tex ? `$$${tex}$$` : line;
        })
        .join('\n');
    })
    .join('');

  source = source.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => stash(tex, true));
  source = source.replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => stash(tex, true));
  source = source.replace(/\\\(([\s\S]+?)\\\)/g, (_, tex) => stash(tex, false));
  source = source.replace(/(?<!\\)\$([^$\n]+?)\$/g, (_, tex) => stash(tex, false));

  // Bare LaTeX environments (e.g. \begin{bmatrix}...\end{bmatrix} without $$) also render.
  source = source.replace(MATRIX_ENV_RE, (tex) => stash(tex, true));

  return markdown(source).replace(/@@math(\d+)@@/g, (_, index) => {
    const item = maths[Number(index)];
    if (!item) return '';
    if (item.display) return `<span class="math-block">${mathToHtml(item.tex, true)}</span>`;
    return mathToHtml(item.tex, false);
  });
};

const attachmentIcon = (kind) => (kind === 'pdf' ? icon('file', 14) : icon('image', 14));

const attachmentChip = (attachment) => {
  if (!attachment) return '';
  return `<div class="chat-attachment">${attachmentIcon(attachment.kind)}<span class="chat-attachment-name">${escapeHtml(
    attachment.fileName
  )}</span></div>`;
};

const renderAttachmentPreview = () => {
  const box = page.querySelector('[data-attach-preview]');
  if (!box) return;
  if (!state.file) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  const isImage = state.file.type.startsWith('image/');
  if (isImage && !state.previewUrl) state.previewUrl = URL.createObjectURL(state.file);
  box.hidden = false;
  box.innerHTML = `<div class="chat-attachment">${
    isImage ? `<img class="chat-attachment-thumb" src="${state.previewUrl}" alt="" />` : attachmentIcon('pdf')
  }<span class="chat-attachment-name">${escapeHtml(state.file.name)}</span><button type="button" class="chat-attachment-x" data-remove-attach title="Remove">${icon(
    'x',
    14
  )}</button></div>`;
  box.querySelector('[data-remove-attach]').addEventListener('click', clearAttachment);
};

const clearAttachment = () => {
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = '';
  state.file = null;
  const input = page.querySelector('[data-file]');
  if (input) input.value = '';
  renderAttachmentPreview();
};

const pickAttachment = (file) => {
  if (!file) return;
  if (!ATTACHMENT_TYPES.includes(file.type)) {
    toast('Attach a PDF or an image (PNG, JPEG, WebP or GIF).', 'error');
    return;
  }
  if (file.size > MAX_ATTACHMENT_MB * 1024 * 1024) {
    toast(`File is too big. Maximum size is ${MAX_ATTACHMENT_MB} MB.`, 'error');
    return;
  }
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = '';
  state.file = file;
  renderAttachmentPreview();
};

const historyModal = () => {
  const modal = openModal({
    title: 'Chat history',
    body: `<div class="stack-sm" data-history>${state.conversations
      .map(
        (conversation) => `<div class="list-row" data-open="${conversation.id}" style="cursor:pointer">
          <div class="row-icon">${icon('chat')}</div>
          <div class="row-main"><div class="row-title">${escapeHtml(conversation.title)}</div><div class="row-sub">${conversation.messageCount} messages · ${timeAgo(conversation.updatedAt)}</div></div>
          <div class="row-actions"><button class="icon-btn" data-del="${conversation.id}" title="Delete">${icon('trash', 14)}</button></div>
        </div>`
      )
      .join('') || '<p class="muted small">No conversations yet.</p>'}</div>`
  });
  modal.body.querySelectorAll('[data-open]').forEach((row) => {
    row.addEventListener('click', (event) => {
      if (event.target.closest('button')) return;
      const conversation = state.conversations.find((item) => item.id === row.dataset.open);
      modal.close();
      selectConversation(conversation);
    });
  });
  modal.body.querySelectorAll('[data-del]').forEach((button) => {
    button.addEventListener('click', async (event) => {
      event.stopPropagation();
      const ok = await confirmDialog({ title: 'Delete chat?', message: 'This conversation will be permanently deleted.', confirmText: 'Delete chat' });
      if (!ok) return;
      try {
        await api.del(`/api/chat/conversations/${button.dataset.del}`);
        state.conversations = state.conversations.filter((item) => item.id !== button.dataset.del);
        if ((state.conversation?._id || state.conversation?.id) === button.dataset.del) state.conversation = null;
        button.closest('.list-row')?.remove();
        toast('Chat deleted.', 'success');
        render();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const loadConversations = async () => {
  try {
    const data = await api.get('/api/chat/conversations');
    state.conversations = data.conversations;
  } catch {
    state.conversations = [];
  }
};

const selectConversation = async (conversation) => {
  if (!conversation) return;
  try {
    const data = await api.get(`/api/chat/conversations/${conversation.id}`);
    state.conversation = data.conversation;
    render();
  } catch (error) {
    toast(error.message, 'error');
  }
};

const newChat = async () => {
  try {
    const data = await api.post('/api/chat/conversations', { title: 'New chat', language: 'en' });
    state.conversation = data.conversation;
    await loadConversations();
    render(true);
  } catch (error) {
    toast(error.message, 'error');
  }
};

const sendMessage = async (text) => {
  if (state.sending) return;
  const content = String(text || '').trim();
  const file = state.file;
  if (!content && !file) return;
  if (!state.conversation) {
    try {
      const data = await api.post('/api/chat/conversations', { title: 'New chat', language: 'en' });
      state.conversation = data.conversation;
    } catch (error) {
      toast(error.message, 'error');
      return;
    }
  }
  state.sending = true;
  const messagesEl = page.querySelector('[data-messages]');
  const userBubble = document.createElement('div');
  userBubble.className = 'chat-msg user';
  const previewUrl = file && file.type.startsWith('image/') ? state.previewUrl || URL.createObjectURL(file) : '';
  const filePreview = file
    ? `<div class="chat-attachment">${
        previewUrl
          ? `<img class="chat-attachment-thumb" src="${previewUrl}" alt="" />`
          : attachmentIcon(file.type === 'application/pdf' ? 'pdf' : 'image')
      }<span class="chat-attachment-name">${escapeHtml(file.name)}</span></div>`
    : '';
  userBubble.innerHTML = `<div class="chat-bubble prose">${content ? renderRich(content) : ''}${filePreview}</div>`;
  messagesEl.appendChild(userBubble);
  const typing = document.createElement('div');
  typing.className = 'chat-msg ai';
  typing.innerHTML = `<div class="chat-bubble"><div class="chat-role">${icon('sparkles', 14)}<span>MyStudy AI</span></div><span class="spinner"></span> Thinking…</div>`;
  messagesEl.appendChild(typing);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  const composer = page.querySelector('[data-input]');
  if (composer) composer.value = '';
  page.querySelector('[data-send]').disabled = true;

  try {
    let data;
    if (file) {
      const form = new FormData();
      form.append('content', content);
      form.append('mode', 'default');
      form.append('language', 'en');
      form.append('file', file);
      data = await api.upload(`/api/chat/conversations/${state.conversation._id}/messages`, form);
    } else {
      data = await api.post(`/api/chat/conversations/${state.conversation._id}/messages`, {
        content,
        mode: 'default',
        language: 'en'
      });
    }
    const usedPreview = state.previewUrl;
    state.file = null;
    state.previewUrl = '';
    state.conversation = data.conversation;
    await loadConversations();
    render(false);
    if (usedPreview) URL.revokeObjectURL(usedPreview);
  } catch (error) {
    typing.remove();
    toast(error.message, 'error', 6000);
    page.querySelector('[data-send]').disabled = false;
  } finally {
    state.sending = false;
  }
};

const messageHtml = (message) => {
  const isUser = message.role === 'user';
  return `<div class="chat-msg ${isUser ? 'user' : 'ai'}">
    <div class="chat-bubble prose">${
      isUser ? '' : `<div class="chat-role">${icon('sparkles', 14)}<span>MyStudy AI</span></div>`
    }${renderRich(message.content || '')}${message.attachment ? attachmentChip(message.attachment) : ''}</div>
  </div>`;
};

const render = (resetScroll = false) => {
  const conversation = state.conversation;
  page.innerHTML = `
    <div class="chat-shell">
      <div class="chat-topbar">
        <button class="btn ghost small" data-new>${icon('plus', 15)} New chat</button>
        <span class="spacer"></span>
        <button class="btn ghost small" data-history>${icon('list', 15)} History</button>
      </div>
      <div class="chat-scroll" data-messages>
        ${
          !conversation || conversation.messages.length === 0
            ? `<div class="chat-empty">
                <div class="stat-icon" style="margin:0 auto 16px;width:54px;height:54px;border-radius:16px">${icon('sparkles', 26)}</div>
                <h2>How can I help you study today?</h2>
                <p class="muted small mt-2" style="max-width:460px;margin:8px auto 22px">Ask a question, attach a PDF or photo of a problem, request a summary or practice numericals. I'll answer like your personal tutor.</p>
                <div class="chat-suggestions" style="justify-content:center">
                  ${SUGGESTIONS.map((suggestion) => `<button class="chip" data-suggestion="${escapeHtml(suggestion)}">${escapeHtml(suggestion)}</button>`).join('')}
                </div>
              </div>`
            : conversation.messages.map(messageHtml).join('')
        }
      </div>
      <div class="chat-composer-wrap">
        <div class="chat-attach-preview" data-attach-preview hidden></div>
        <form class="chat-composer" data-composer>
          <button class="chat-icon-btn" type="button" data-attach title="Attach a PDF or image">${icon('paperclip', 19)}</button>
          <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp,image/gif" data-file hidden />
          <textarea class="textarea" data-input placeholder="Message MyStudy AI…" rows="1"></textarea>
          <button class="chat-send-btn" type="submit" data-send title="Send">${icon('arrowUp', 18)}</button>
        </form>
        <p class="chat-disclaimer">MyStudy AI can make mistakes. Verify important facts with your textbook or lecturer.</p>
      </div>
    </div>`;

  wireComposer();
  page.querySelector('[data-history]').addEventListener('click', historyModal);
  page.querySelector('[data-new]').addEventListener('click', newChat);
  renderAttachmentPreview();
  const el = page.querySelector('[data-messages]');
  if (el) el.scrollTop = resetScroll ? 0 : el.scrollHeight;
};

function wireComposer() {
  const form = page.querySelector('[data-composer]');
  const input = page.querySelector('[data-input]');
  const fileInput = page.querySelector('[data-file]');
  if (!form || !input) return;
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  input.addEventListener('paste', (event) => {
    const item = [...(event.clipboardData?.items || [])].find((entry) => entry.type.startsWith('image/'));
    if (!item) return;
    const file = item.getAsFile();
    if (!file) return;
    event.preventDefault();
    pickAttachment(file);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    sendMessage(input.value);
  });
  page.querySelector('[data-attach]').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const chosen = fileInput.files?.[0];
    fileInput.value = '';
    pickAttachment(chosen);
  });
  page.querySelectorAll('[data-suggestion]').forEach((button) => {
    button.addEventListener('click', () => sendMessage(button.dataset.suggestion));
  });
}

await katexReady;
await loadConversations();
const requestedId = new URLSearchParams(location.search).get('id');
const initialId = requestedId || state.conversations[0]?.id;
if (initialId) {
  try {
    const data = await api.get(`/api/chat/conversations/${initialId}`);
    state.conversation = data.conversation;
  } catch {
    state.conversation = null;
  }
}
render(true);
