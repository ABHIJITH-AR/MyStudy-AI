import { mount } from '../layout.js';
import { api, blobUrl } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, toast, setBusy, emptyState, formatDate, downloadBlob, qs, debounce } from '../ui.js';

const { page } = await mount({ title: 'Study Materials', subtitle: 'Upload PDFs, slides and images' });

const state = { materials: [], subjects: [], q: '', kind: '' };
const kindIcon = { pdf: 'file', image: 'image', document: 'notes', other: 'file' };
const formatSize = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const uploadModal = () => {
  const modal = openModal({
    title: 'Upload study material',
    body: `
      <div class="field">
        <div class="dropzone" data-dropzone>
          ${icon('upload')}
          <div style="font-weight:600;color:var(--text)">Drop a file here or click to browse</div>
          <div class="small mt-1">PDF, images, Word, PowerPoint or text · up to 25 MB</div>
          <input type="file" data-file hidden accept=".pdf,image/*,.doc,.docx,.ppt,.pptx,.txt" />
        </div>
        <div class="small mt-2" data-file-name class="muted"></div>
      </div>
      <div class="form-row">
        <div class="field">
          <label class="label">Subject</label>
          <select class="select" data-subject>
            <option value="">No subject</option>
            ${state.subjects.map((subject) => `<option value="${subject._id}">${escapeHtml(subject.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Module</label>
          <input class="input" data-module placeholder="e.g. Module 2" />
        </div>
      </div>
      <div class="field">
        <label class="label">Display name</label>
        <input class="input" data-name placeholder="Leave blank to use the file name" />
      </div>
      <div class="field">
        <label class="label">Description <span class="muted tiny">(optional)</span></label>
        <textarea class="textarea" data-description placeholder="What's inside this material?"></textarea>
      </div>`,
    footer: `<button class="btn" data-save>${icon('upload')} Upload material</button>`
  });

  const dropzone = modal.body.querySelector('[data-dropzone]');
  const input = modal.body.querySelector('[data-file]');
  let file = null;
  const showFile = (chosen) => {
    file = chosen;
    modal.body.querySelector('[data-file-name]').innerHTML = chosen
      ? `<span class="badge cyan">${escapeHtml(chosen.name)}</span> <span class="muted">${formatSize(chosen.size)}</span>`
      : '';
    if (chosen && !modal.body.querySelector('[data-name]').value) {
      modal.body.querySelector('[data-name]').value = chosen.name.replace(/\.[^.]+$/, '');
    }
  };
  dropzone.addEventListener('click', () => input.click());
  input.addEventListener('change', () => showFile(input.files[0] || null));
  ['dragenter', 'dragover'].forEach((event) => dropzone.addEventListener(event, (e) => { e.preventDefault(); dropzone.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach((event) => dropzone.addEventListener(event, (e) => { e.preventDefault(); dropzone.classList.remove('dragover'); }));
  dropzone.addEventListener('drop', (event) => {
    if (event.dataTransfer.files?.length) showFile(event.dataTransfer.files[0]);
  });

  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    if (!file) {
      toast('Choose a file to upload.', 'error');
      return;
    }
    const subjectId = modal.body.querySelector('[data-subject]').value;
    const subjectName = state.subjects.find((subject) => subject._id === subjectId)?.name || '';
    const form = new FormData();
    form.append('file', file);
    form.append('name', modal.body.querySelector('[data-name]').value.trim() || file.name);
    form.append('description', modal.body.querySelector('[data-description]').value.trim());
    form.append('subjectId', subjectId);
    form.append('subjectName', subjectName);
    form.append('moduleName', modal.body.querySelector('[data-module]').value.trim());
    const button = modal.footerEl.querySelector('[data-save]');
    setBusy(button, true, 'Uploading…');
    try {
      await api.upload('/api/materials', form);
      toast('Material uploaded.', 'success');
      modal.close();
      load(false);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });
};

const viewMaterial = async (material) => {
  const modal = openModal({
    title: material.name,
    size: 'wide',
    body: '<div class="loading-block"><span class="spinner"></span>Preparing preview…</div>',
    footer: `<button class="btn ghost" data-download>${icon('download')} Download</button>${material.extractionStatus === 'done' ? `<button class="btn ghost" data-text>${icon('notes')} Extracted text</button>` : ''}<button class="btn ghost" data-close>Close</button>`
  });
  try {
    if (material.kind === 'image') {
      const url = await blobUrl(`/api/materials/${material._id}/view`);
      modal.body.innerHTML = `<div class="center"><img src="${url}" alt="${escapeHtml(material.name)}" style="max-width:100%;border-radius:12px" /></div>`;
    } else if (material.kind === 'pdf') {
      const url = await blobUrl(`/api/materials/${material._id}/view`);
      modal.body.innerHTML = `<iframe class="viewer-frame" src="${url}" title="${escapeHtml(material.name)}"></iframe>
        <p class="muted tiny mt-2">If the preview does not load, download the file and open it in your PDF reader.</p>`;
    } else {
      modal.body.innerHTML = `<div class="empty"><div class="empty-icon">${icon(kindIcon[material.kind] || 'file')}</div><h3>Preview not available</h3><p>Download this file to open it on your device.</p></div>`;
    }
  } catch (error) {
    modal.body.innerHTML = `<p class="muted">${escapeHtml(error.message)}</p>`;
  }

  modal.footerEl.querySelector('[data-download]').addEventListener('click', async () => {
    try {
      const response = await api.raw(`/api/materials/${material._id}/download`);
      const blob = await response.blob();
      downloadBlob(blob, material.file.fileName);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  modal.footerEl.querySelector('[data-text]')?.addEventListener('click', async () => {
    try {
      const data = await api.get(`/api/materials/${material._id}/text`);
      const textModal = openModal({
        title: 'Extracted text',
        size: 'wide',
        body: `<div class="prose" style="white-space:pre-wrap;max-height:60vh;overflow:auto">${escapeHtml(data.text || 'No text extracted.')}</div>`,
        footer: `<button class="btn ghost" data-copy>${icon('copy')} Copy text</button>`
      });
      textModal.footerEl.querySelector('[data-copy]').addEventListener('click', async () => {
        await navigator.clipboard.writeText(data.text || '');
        toast('Text copied.', 'success');
      });
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  modal.footerEl.querySelector('[data-close]').addEventListener('click', () => modal.close());
};

const render = () => {
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Study Materials</div>
        <div class="page-subtitle">${state.materials.length} file${state.materials.length === 1 ? '' : 's'} · PDFs, slides and images for your subjects</div>
      </div>
      <div class="page-actions"><button class="btn" data-upload>${icon('upload')} Upload file</button></div>
    </div>
    <div class="card mb-3" style="padding:14px">
      <div class="flex flex-wrap">
        <div class="search-input-wrap" style="flex:1;min-width:220px">${icon('search')}<input class="input" data-search placeholder="Search materials…" value="${escapeHtml(state.q)}" /></div>
        <div class="flex flex-wrap">
          ${[['', 'All'], ['pdf', 'PDFs'], ['image', 'Images'], ['document', 'Documents']]
            .map(([value, label]) => `<button class="chip ${state.kind === value ? 'active' : ''}" data-kind="${value}">${label}</button>`)
            .join('')}
        </div>
      </div>
    </div>
    ${
      state.materials.length
        ? `<div class="stack-sm">
            ${state.materials
              .map(
                (material) => `<div class="card material-card">
                  <div class="material-thumb">${icon(kindIcon[material.kind] || 'file')}</div>
                  <div style="min-width:0;flex:1">
                    <div class="row-title" style="font-weight:650">${escapeHtml(material.name)}</div>
                    <div class="muted small mt-1">${escapeHtml(material.subjectName || 'General')}${material.moduleName ? ` · ${escapeHtml(material.moduleName)}` : ''} · ${formatSize(material.file.size)} · ${formatDate(material.createdAt)}</div>
                    ${material.description ? `<div class="muted tiny mt-1 truncate">${escapeHtml(material.description)}</div>` : ''}
                  </div>
                  <div class="flex" style="flex:none">
                    <span class="badge muted">${escapeHtml(material.kind.toUpperCase())}</span>
                    <button class="icon-btn" data-view="${material._id}" title="Open">${icon('eye', 16)}</button>
                    <button class="icon-btn" data-download-id="${material._id}" title="Download">${icon('download', 16)}</button>
                    <button class="icon-btn" data-delete="${material._id}" title="Delete">${icon('trash', 16)}</button>
                  </div>
                </div>`
              )
              .join('')}
          </div>`
        : emptyState({
            iconName: 'materials',
            title: 'No study materials yet',
            text: 'Upload lecture slides, PDFs or handwritten notes to keep everything in one place.',
            action: '<button class="btn" data-upload>Upload your first file</button>'
          })
    }`;
  page.querySelectorAll('[data-upload]').forEach((button) => button.addEventListener('click', uploadModal));
  const search = page.querySelector('[data-search]');
  search.addEventListener(
    'input',
    debounce(() => {
      state.q = search.value.trim();
      load(false);
    }, 350)
  );
  page.querySelectorAll('[data-kind]').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.kind = chip.dataset.kind;
      load(false);
    });
  });
  page.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => {
      const material = state.materials.find((item) => item._id === button.dataset.view);
      if (material) viewMaterial(material);
    });
  });
  page.querySelectorAll('[data-download-id]').forEach((button) => {
    button.addEventListener('click', async () => {
      const material = state.materials.find((item) => item._id === button.dataset.downloadId);
      try {
        const response = await api.raw(`/api/materials/${material._id}/download`);
        const blob = await response.blob();
        downloadBlob(blob, material.file.fileName);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  page.querySelectorAll('[data-delete]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Delete material?', message: 'This file will be removed from your library.', confirmText: 'Delete file' });
      if (!ok) return;
      try {
        await api.del(`/api/materials/${button.dataset.delete}`);
        toast('Material deleted.', 'success');
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const load = async (showLoader = true) => {
  if (showLoader) page.innerHTML = '<div class="loading-block"><span class="spinner"></span>Loading materials…</div>';
  try {
    const params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.kind) params.set('kind', state.kind);
    const [materialsData, subjectsData] = await Promise.all([api.get(`/api/materials?${params}`), api.get('/api/subjects')]);
    state.materials = materialsData.materials;
    state.subjects = subjectsData.subjects;
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
void qs;
