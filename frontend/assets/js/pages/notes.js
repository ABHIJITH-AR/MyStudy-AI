import { mount } from '../layout.js';
import { api, ApiError } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, toast, setBusy, emptyState, formatDateTime, qs, debounce } from '../ui.js';

const { page } = await mount({ title: 'Notes', subtitle: 'Write, organise and revise' });

const colors = {
  yellow: '#ffe58a',
  blue: '#a8dcff',
  green: '#b4f0c5',
  pink: '#ffb7dd',
  purple: '#d9c2ff',
  orange: '#ffc79e'
};

const QUEUE_KEY = 'msai_note_queue';
const state = { notes: [], subjects: [], tab: 'all', subject: '', folder: '', q: '' };

const queue = () => {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
};
const saveQueue = (items) => localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
const enqueue = (operation) => saveQueue([...queue(), operation]);

const flushQueue = async () => {
  const operations = queue();
  if (!operations.length || !navigator.onLine) return;
  try {
    await api.post('/api/notes/sync', { operations });
    saveQueue([]);
    toast('Offline notes synced to the cloud.', 'success');
    load(false);
  } catch {
    // keep the queue for the next attempt
  }
};

const noteEditor = (note = null, presetSubject = '') => {
  const isEdit = Boolean(note);
  const folders = [...new Set(state.notes.map((item) => item.folder).filter(Boolean))];
  const modal = openModal({
    title: isEdit ? 'Edit note' : 'New note',
    size: 'wide',
    body: `
      <input class="input" data-title placeholder="Note title" value="${escapeHtml(note?.title === 'Untitled note' ? '' : note?.title || '')}" style="font-size:17px;font-weight:650;border:0;background:transparent;padding:0 0 10px;border-bottom:1px solid var(--border);border-radius:0;margin-bottom:16px" />
      <div class="form-row">
        <div class="field">
          <label class="label">Subject</label>
          <select class="select" data-subject>
            <option value="">No subject</option>
            ${state.subjects.map((subject) => `<option value="${subject._id}" ${note?.subjectId === subject._id || presetSubject === subject._id ? 'selected' : ''}>${escapeHtml(subject.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Folder</label>
          <input class="input" data-folder list="folder-list" placeholder="e.g. Class notes" value="${escapeHtml(note?.folder || '')}" />
          <datalist id="folder-list">${folders.map((folder) => `<option value="${escapeHtml(folder)}"></option>`).join('')}</datalist>
        </div>
      </div>
      <div class="field">
        <label class="label">Module <span class="muted tiny">(optional)</span></label>
        <input class="input" data-module placeholder="e.g. Module 2" value="${escapeHtml(note?.moduleName || '')}" />
      </div>
      <div class="field">
        <label class="label">Content</label>
        <textarea class="textarea" data-content rows="12" placeholder="Write your notes here…" style="min-height:260px;font-size:14px">${escapeHtml(note?.content || '')}</textarea>
      </div>
      <div class="field">
        <label class="label">Colour</label>
        <div class="flex" data-colors style="flex-wrap:wrap">
          ${Object.entries(colors)
            .map(
              ([name, hex]) =>
                `<button type="button" class="chip ${(note?.color || 'yellow') === name ? 'active' : ''}" data-color="${name}" style="padding:7px 11px"><span class="dot" style="background:${hex}"></span></button>`
            )
            .join('')}
        </div>
      </div>`,
    footer: `<button class="btn" data-save>${icon('check')} ${isEdit ? 'Save changes' : 'Create note'}</button>`
  });

  let color = note?.color || 'yellow';
  modal.body.querySelectorAll('[data-color]').forEach((button) => {
    button.addEventListener('click', () => {
      color = button.dataset.color;
      modal.body.querySelectorAll('[data-color]').forEach((item) => item.classList.toggle('active', item === button));
    });
  });

  const save = async () => {
    const payload = {
      title: modal.body.querySelector('[data-title]').value.trim() || 'Untitled note',
      content: modal.body.querySelector('[data-content]').value,
      subjectId: modal.body.querySelector('[data-subject]').value || null,
      folder: modal.body.querySelector('[data-folder]').value.trim(),
      moduleName: modal.body.querySelector('[data-module]').value.trim(),
      color
    };
    const button = modal.footerEl.querySelector('[data-save]');
    setBusy(button, true, 'Saving…');
    try {
      if (isEdit) {
        await api.patch(`/api/notes/${note._id}`, payload);
        toast('Note saved.', 'success');
      } else {
        await api.post('/api/notes', payload);
        toast('Note created.', 'success');
      }
      modal.close();
      load(false);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'NETWORK_ERROR') {
        if (isEdit) {
          enqueue({ op: 'update', noteId: note._id, data: payload });
        } else {
          enqueue({ op: 'create', clientId: `local-${Date.now()}`, data: payload });
        }
        toast('You are offline. Your note is saved locally and will sync when you reconnect.', 'info', 5000);
        modal.close();
      } else {
        setBusy(button, false);
        toast(error.message, 'error');
      }
    }
  };

  modal.footerEl.querySelector('[data-save]').addEventListener('click', save);
  modal.body.querySelector('[data-title]').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      modal.body.querySelector('[data-content]').focus();
    }
  });
};

const render = () => {
  const inTrash = state.tab === 'trash';
  const subjectsById = Object.fromEntries(state.subjects.map((subject) => [subject._id, subject.name]));
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Notes</div>
        <div class="page-subtitle">Capture class notes, summaries and ideas in one place</div>
      </div>
      <div class="page-actions">
        ${inTrash ? '' : `<button class="btn ghost" data-export>${icon('download')} Export all</button><button class="btn" data-new>${icon('plus')} New note</button>`}
      </div>
    </div>

    <div class="tabs">
      <button class="tab ${state.tab === 'all' ? 'active' : ''}" data-tab="all">All notes</button>
      <button class="tab ${state.tab === 'trash' ? 'active' : ''}" data-tab="trash">Trash</button>
    </div>

    <div class="card mb-3" style="padding:14px">
      <div class="flex flex-wrap">
        <div class="search-input-wrap" style="flex:1;min-width:220px">
          ${icon('search')}
          <input class="input" data-search placeholder="Search notes…" value="${escapeHtml(state.q)}" />
        </div>
        <select class="select" data-filter-subject style="width:auto;min-width:160px">
          <option value="">All subjects</option>
          ${state.subjects.map((subject) => `<option value="${subject._id}" ${state.subject === subject._id ? 'selected' : ''}>${escapeHtml(subject.name)}</option>`).join('')}
        </select>
        <select class="select" data-filter-folder style="width:auto;min-width:140px">
          <option value="">All folders</option>
          ${[...new Set(state.notes.map((note) => note.folder).filter(Boolean))].map((folder) => `<option ${state.folder === folder ? 'selected' : ''}>${escapeHtml(folder)}</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="notes-grid">
      ${state.notes
        .map(
          (note) => `
        <div class="note-card ${note.pinned ? 'pinned' : ''}" data-note="${note._id}">
          <div class="note-color-bar" style="background:${colors[note.color] || colors.yellow}"></div>
          <div class="note-title">${escapeHtml(note.title)}</div>
          <div class="note-preview">${escapeHtml(note.content || 'Empty note')}</div>
          <div class="note-meta">
            ${note.pinned ? `<span title="Pinned">${icon('pin', 12)}</span>` : ''}
            <span>${escapeHtml(subjectsById[note.subjectId] || 'General')}</span>
            ${note.folder ? `<span class="dot-sep"></span><span>${escapeHtml(note.folder)}</span>` : ''}
            <span class="spacer"></span>
            <span>${formatDateTime(note.updatedAt)}</span>
          </div>
          <div class="note-actions">
            ${
              inTrash
                ? `<button class="icon-btn" data-restore="${note._id}" title="Restore">${icon('refresh', 14)}</button>
                   <button class="icon-btn" data-destroy="${note._id}" title="Delete forever">${icon('trash', 14)}</button>`
                : `<button class="icon-btn" data-pin="${note._id}" title="${note.pinned ? 'Unpin' : 'Pin'}">${icon('pin', 14)}</button>
                   <button class="icon-btn" data-edit-note="${note._id}" title="Edit">${icon('edit', 14)}</button>
                   <button class="icon-btn" data-trash="${note._id}" title="Move to trash">${icon('trash', 14)}</button>`
            }
          </div>
        </div>`
        )
        .join('') ||
      emptyState({
        iconName: inTrash ? 'trash' : 'notes',
        title: inTrash ? 'Trash is empty' : 'No notes found',
        text: inTrash ? 'Deleted notes will appear here for recovery.' : state.q || state.subject ? 'Try changing your filters or create a new note.' : 'Create your first note to start building your study library.',
        action: inTrash ? '' : '<button class="btn" data-new>New note</button>'
      })}
    </div>
    <p class="muted tiny center mt-4">Notes save to your account and sync across devices.</p>
  `;

  const search = page.querySelector('[data-search]');
  search?.addEventListener(
    'input',
    debounce(() => {
      state.q = search.value.trim();
      load(false);
    }, 350)
  );
  page.querySelectorAll('[data-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.tab = tab.dataset.tab;
      load();
    });
  });
  page.querySelector('[data-filter-subject]')?.addEventListener('change', (event) => {
    state.subject = event.target.value;
    load(false);
  });
  page.querySelector('[data-filter-folder]')?.addEventListener('change', (event) => {
    state.folder = event.target.value;
    load(false);
  });
  page.querySelectorAll('[data-new]').forEach((button) => button.addEventListener('click', () => noteEditor()));
  page.querySelectorAll('[data-note]').forEach((card) => {
    card.addEventListener('click', (event) => {
      if (event.target.closest('button')) return;
      const note = state.notes.find((item) => item._id === card.dataset.note);
      if (!note) return;
      if (state.tab === 'trash') {
        toast('Restore this note to edit it.', 'info');
        return;
      }
      noteEditor(note);
    });
  });
  page.querySelectorAll('[data-edit-note]').forEach((button) => {
    button.addEventListener('click', () => {
      const note = state.notes.find((item) => item._id === button.dataset.editNote);
      if (note) noteEditor(note);
    });
  });
  page.querySelectorAll('[data-pin]').forEach((button) => {
    button.addEventListener('click', async () => {
      const note = state.notes.find((item) => item._id === button.dataset.pin);
      try {
        await api.patch(`/api/notes/${note._id}`, { pinned: !note.pinned });
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  page.querySelectorAll('[data-trash]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Move to trash?', message: 'You can restore this note from the trash later.', confirmText: 'Move to trash', danger: false });
      if (!ok) return;
      try {
        await api.del(`/api/notes/${button.dataset.trash}`);
        toast('Note moved to trash.', 'success');
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  page.querySelectorAll('[data-restore]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await api.post(`/api/notes/${button.dataset.restore}/restore`);
        toast('Note restored.', 'success');
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  page.querySelectorAll('[data-destroy]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Delete forever?', message: 'This note will be permanently removed. This cannot be undone.', confirmText: 'Delete forever' });
      if (!ok) return;
      try {
        await api.del(`/api/notes/${button.dataset.destroy}/permanent`);
        toast('Note permanently deleted.', 'success');
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  page.querySelector('[data-export]')?.addEventListener('click', () => {
    const text = state.notes
      .map((note) => `# ${note.title}\n\n${note.content || ''}\n\n---\n`)
      .join('\n');
    const blob = new Blob([text], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mystudy-notes-${new Date().toISOString().slice(0, 10)}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Notes exported.', 'success');
  });
};

const load = async (showLoader = true) => {
  if (showLoader) page.innerHTML = '<div class="loading-block"><span class="spinner"></span>Loading notes…</div>';
  try {
    const params = new URLSearchParams();
    if (state.tab === 'trash') params.set('trashed', 'true');
    if (state.subject) params.set('subjectId', state.subject);
    if (state.folder) params.set('folder', state.folder);
    if (state.q) params.set('q', state.q);
    const [notesData, subjectsData] = await Promise.all([api.get(`/api/notes?${params}`), api.get('/api/subjects')]);
    state.notes = notesData.notes;
    state.subjects = subjectsData.subjects;
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

window.addEventListener('online', flushQueue);
flushQueue();
load();
void qs;
