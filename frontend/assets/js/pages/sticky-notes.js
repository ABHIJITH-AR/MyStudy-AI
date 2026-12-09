import { mount } from '../layout.js';
import { api, blobUrl } from '../api.js';
import { icon, escapeHtml, toast, confirmDialog, openModal, debounce } from '../ui.js';

const { page } = await mount({ title: 'Sticky Notes', subtitle: 'A visual pinboard for quick ideas' });

const colorCycle = ['yellow', 'pink', 'blue', 'green', 'purple', 'orange'];
const state = { notes: [], archived: false, zTop: 100 };

const saveNote = debounce(async (id, updates) => {
  try {
    await api.patch(`/api/sticky-notes/${id}`, updates);
  } catch (error) {
    toast(error.message, 'error');
  }
}, 600);

const loadImage = async (img, noteId, imageId) => {
  try {
    const url = await blobUrl(`/api/sticky-notes/${noteId}/images/${imageId}`);
    img.src = url;
    img.dataset.objectUrl = url;
  } catch {
    img.style.display = 'none';
  }
};

const previewImage = async (noteId, imageId) => {
  const modal = openModal({ title: 'Sticky note image', size: 'wide', body: '<div class="loading-block"><span class="spinner"></span>Loading image…</div>' });
  modal.body.innerHTML = `<div class="center"><img data-preview style="max-width:100%;border-radius:12px" alt="Sticky note image" /></div>`;
  const img = modal.body.querySelector('[data-preview]');
  await loadImage(img, noteId, imageId);
};

const renderBoard = () => {
  const notes = state.notes;
  const maxX = Math.max(0, ...notes.map((note) => note.position?.x || 0));
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Sticky Notes</div>
        <div class="page-subtitle">Drag notes anywhere on the board · add pictures · pin the important ones</div>
      </div>
      <div class="page-actions">
        <button class="btn ghost" data-archived>${icon(state.archived ? 'grid' : 'archive' in {} ? 'archive' : 'trash')} ${state.archived ? 'Back to board' : 'Archived'}</button>
        ${state.archived ? '' : `<button class="btn" data-new>${icon('plus')} New sticky</button>`}
      </div>
    </div>
    ${
      state.archived
        ? `<div class="grid grid-auto">
            ${notes
              .map(
                (note) => `<div class="card archived-sticky">
                  <div class="row-between mb-2"><span class="badge muted">${escapeHtml(note.color)}</span><span class="tiny muted">${new Date(note.updatedAt).toLocaleDateString('en-IN')}</span></div>
                  <div class="card-title">${escapeHtml(note.title || 'Untitled sticky')}</div>
                  <p class="card-sub" style="white-space:pre-wrap">${escapeHtml((note.content || '').slice(0, 160))}</p>
                  <div class="flex mt-3">
                    <button class="btn ghost small" data-restore="${note._id}">${icon('refresh', 14)} Restore</button>
                    <button class="btn danger small" data-destroy="${note._id}">${icon('trash', 14)} Delete</button>
                  </div>
                </div>`
              )
              .join('') || '<div class="empty"><div class="empty-icon">' + icon('sticky') + '</div><h3>No archived notes</h3><p>Archived sticky notes will appear here.</p></div>'}
          </div>`
        : `<div class="board-wrap" data-board>
            <div class="board-grid"></div>
            ${notes
              .map(
                (note) => `
              <div class="sticky ${note.color} ${note.pinned ? 'pinned' : ''}" data-sticky="${note._id}" style="left:${Math.max(12, note.position?.x || 40)}px;top:${Math.max(12, note.position?.y || 40)}px;z-index:${note.zIndex || 1}">
                <div class="sticky-head">
                  <div class="sticky-title" contenteditable spellcheck="false" data-title>${escapeHtml(note.title || '')}</div>
                  <div class="sticky-tools">
                    <button data-pin title="Pin">${icon('pin', 13)}</button>
                    <button data-color title="Change colour">${icon('sparkles', 13)}</button>
                    <button data-upload title="Add image">${icon('image', 13)}</button>
                    <button data-archive title="Archive">${icon('check', 13)}</button>
                    <button data-destroy title="Delete">${icon('trash', 13)}</button>
                  </div>
                </div>
                ${note.images?.length ? `<div class="sticky-images">${note.images.map((image) => `<img class="sticky-img" data-image="${image.fileId}" alt="${escapeHtml(image.fileName)}" />`).join('')}</div>` : ''}
                <div class="sticky-body" contenteditable spellcheck="false" data-body>${escapeHtml(note.content || '')}</div>
              </div>`
              )
              .join('')}
            ${
              notes.length
                ? ''
                : `<div style="position:absolute;inset:0;display:grid;place-items:center;pointer-events:none"><div class="empty" style="pointer-events:auto"><div class="empty-icon">${icon('sticky')}</div><h3>Your board is empty</h3><p>Add a sticky note for quick reminders, formulas or ideas.</p><button class="btn" data-new>${icon('plus')} New sticky</button></div></div>`
            }
          </div>
          <p class="muted tiny center mt-3">Tip: drag by the note header. Changes save automatically. Board width ${Math.max(maxX + 260, 600)}px.</p>`
    }
  `;

  page.querySelectorAll('[data-new]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        const data = await api.post('/api/sticky-notes', { title: '', content: '', color: colorCycle[state.notes.length % colorCycle.length] });
        toast('Sticky note added.', 'success');
        state.notes.push(data.note);
        renderBoard();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });

  if (state.archived) {
    page.querySelectorAll('[data-restore]').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          await api.post(`/api/sticky-notes/${button.dataset.restore}/restore`);
          toast('Sticky note restored.', 'success');
          load();
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });
    page.querySelectorAll('[data-destroy]').forEach((button) => {
      button.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: 'Delete forever?', message: 'This sticky note and its pictures will be permanently removed.', confirmText: 'Delete forever' });
        if (!ok) return;
        try {
          await api.del(`/api/sticky-notes/${button.dataset.destroy}/permanent`);
          toast('Sticky note deleted.', 'success');
          load();
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });
    return;
  }

  const board = page.querySelector('[data-board]');

  page.querySelectorAll('[data-sticky]').forEach((node) => {
    const noteId = node.dataset.sticky;
    const note = state.notes.find((item) => item._id === noteId);
    const title = node.querySelector('[data-title]');
    const body = node.querySelector('[data-body]');
    const head = node.querySelector('.sticky-head');

    title.addEventListener('input', () => saveNote(noteId, { title: title.textContent.trim() }));
    body.addEventListener('input', () => saveNote(noteId, { content: body.textContent }));
    node.addEventListener('mousedown', () => {
      state.zTop += 1;
      node.style.zIndex = state.zTop;
      saveNote(noteId, { zIndex: state.zTop });
    });

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let originX = 0;
    let originY = 0;

    const onPointerDown = (event) => {
      if (event.target.closest('button') || event.target.closest('[contenteditable]')) return;
      dragging = true;
      node.classList.add('dragging');
      const rect = node.getBoundingClientRect();
      const boardRect = board.getBoundingClientRect();
      startX = event.clientX;
      startY = event.clientY;
      originX = rect.left - boardRect.left;
      originY = rect.top - boardRect.top;
      head.setPointerCapture(event.pointerId);
      event.preventDefault();
    };
    const onPointerMove = (event) => {
      if (!dragging) return;
      const x = Math.max(8, originX + event.clientX - startX);
      const y = Math.max(8, originY + event.clientY - startY);
      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
    };
    const onPointerUp = async () => {
      if (!dragging) return;
      dragging = false;
      node.classList.remove('dragging');
      const x = parseFloat(node.style.left) || 0;
      const y = parseFloat(node.style.top) || 0;
      saveNote(noteId, { position: { x, y } });
    };
    head.addEventListener('pointerdown', onPointerDown);
    head.addEventListener('pointermove', onPointerMove);
    head.addEventListener('pointerup', onPointerUp);
    head.addEventListener('pointercancel', onPointerUp);

    node.querySelectorAll('[data-image]').forEach((img) => {
      const imageId = img.dataset.image;
      loadImage(img, noteId, imageId);
      img.addEventListener('click', () => previewImage(noteId, imageId));
    });

    node.querySelector('[data-pin]').addEventListener('click', async () => {
      try {
        const data = await api.patch(`/api/sticky-notes/${noteId}/pin`);
        Object.assign(note, data.note);
        renderBoard();
      } catch (error) {
        toast(error.message, 'error');
      }
    });

    node.querySelector('[data-color]').addEventListener('click', async () => {
      const next = colorCycle[(colorCycle.indexOf(note.color) + 1) % colorCycle.length];
      try {
        await api.patch(`/api/sticky-notes/${noteId}`, { color: next });
        note.color = next;
        node.className = `sticky ${next} ${note.pinned ? 'pinned' : ''}`;
      } catch (error) {
        toast(error.message, 'error');
      }
    });

    node.querySelector('[data-upload]').addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = true;
      input.addEventListener('change', async () => {
        if (!input.files.length) return;
        const form = new FormData();
        [...input.files].forEach((file) => form.append('images', file));
        try {
          await api.upload(`/api/sticky-notes/${noteId}/images`, form);
          toast('Picture added to sticky note.', 'success');
          load();
        } catch (error) {
          toast(error.message, 'error');
        }
      });
      input.click();
    });

    node.querySelector('[data-archive]').addEventListener('click', async () => {
      try {
        await api.del(`/api/sticky-notes/${noteId}`);
        state.notes = state.notes.filter((item) => item._id !== noteId);
        renderBoard();
      } catch (error) {
        toast(error.message, 'error');
      }
    });

    node.querySelector('[data-destroy]').addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Delete sticky note?', message: 'This permanently removes the sticky note and its pictures.', confirmText: 'Delete' });
      if (!ok) return;
      try {
        await api.del(`/api/sticky-notes/${noteId}/permanent`);
        state.notes = state.notes.filter((item) => item._id !== noteId);
        renderBoard();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const load = async () => {
  page.innerHTML = '<div class="loading-block"><span class="spinner"></span>Loading your board…</div>';
  try {
    const data = await api.get(`/api/sticky-notes?archived=${state.archived}`);
    state.notes = data.notes;
    renderBoard();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

page.addEventListener('click', () => {});
const bindArchivedToggle = () => {
  const observer = new MutationObserver(() => {
    const button = page.querySelector('[data-archived]');
    if (button && !button.dataset.bound) {
      button.dataset.bound = '1';
      button.addEventListener('click', () => {
        state.archived = !state.archived;
        load();
      });
    }
  });
  observer.observe(page, { childList: true, subtree: true });
};
bindArchivedToggle();
load();
