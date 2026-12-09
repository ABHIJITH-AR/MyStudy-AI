import { mount } from '../layout.js';
import { api } from '../api.js';
import {
  icon,
  escapeHtml,
  openModal,
  confirmDialog,
  toast,
  setBusy,
  emptyState,
  loadingBlock,
  colorFor
} from '../ui.js';

const { page } = await mount({ title: 'Syllabus', subtitle: 'Track your KTU modules and topics' });

const state = { subjects: [], meta: {}, query: '', selected: null };

const SEMESTERS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'];

const addModal = () => {
  const modal = openModal({
    title: 'Add syllabus',
    body: `
      <div class="form-row">
        <div class="field"><label class="label">Subject name <span class="req">*</span></label><input class="input" data-name placeholder="e.g. Database Management Systems" /></div>
        <div class="field"><label class="label">Subject code</label><input class="input" data-code placeholder="e.g. CST 204" /></div>
      </div>
      <div class="form-row">
        <div class="field"><label class="label">Semester</label><select class="select" data-semester><option value="">Select</option>${SEMESTERS.map((s) => `<option>${s}</option>`).join('')}</select></div>
        <div class="field"><label class="label">Branch</label><input class="input" data-branch value="${escapeHtml(state.meta.branches?.[0] || 'CSE')}" /></div>
        <div class="field"><label class="label">Scheme</label><input class="input" data-scheme value="2024" /></div>
      </div>
      <div class="field"><label class="label">Module title <span class="muted tiny">(optional)</span></label><input class="input" data-module placeholder="e.g. Module 1 — Introduction" /></div>
      <div class="field"><label class="label">Topics <span class="muted tiny">(one per line)</span></label><textarea class="textarea" data-topics placeholder="ER model&#10;Normalization&#10;SQL joins"></textarea></div>`,
    footer: `<button class="btn" data-save>${icon('check')} Add syllabus</button>`
  });
  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const name = modal.body.querySelector('[data-name]').value.trim();
    if (!name) return toast('Enter a subject name.', 'error');
    const moduleTitle = modal.body.querySelector('[data-module]').value.trim();
    const topics = modal.body.querySelector('[data-topics]').value
      .split('\n')
      .map((topic) => topic.trim())
      .filter(Boolean);
    const modules = moduleTitle ? [{ number: '1', title: moduleTitle, topics: topics.map((title) => ({ title })) }] : [];
    const button = modal.footerEl.querySelector('[data-save]');
    setBusy(button, true, 'Adding…');
    try {
      await api.post('/api/syllabus', {
        name,
        code: modal.body.querySelector('[data-code]').value.trim(),
        semester: modal.body.querySelector('[data-semester]').value,
        branch: modal.body.querySelector('[data-branch]').value.trim(),
        scheme: modal.body.querySelector('[data-scheme]').value.trim(),
        modules
      });
      toast('Syllabus added.', 'success');
      modal.close();
      load(false);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });
};

const importModal = () => {
  const modal = openModal({
    title: 'Import syllabus PDF',
    body: `
      <div class="field"><label class="label">Syllabus PDF <span class="req">*</span></label><input class="input" type="file" accept="application/pdf,.pdf" data-file /></div>
      <div class="form-row">
        <div class="field"><label class="label">Subject name</label><input class="input" data-name placeholder="Optional if written in PDF" /></div>
        <div class="field"><label class="label">Scheme</label><input class="input" data-scheme value="2024" /></div>
      </div>
      <div class="form-row">
        <div class="field"><label class="label">Branch</label><input class="input" data-branch value="${escapeHtml(state.meta.branches?.[0] || 'CSE')}" /></div>
        <div class="field"><label class="label">Semester</label><select class="select" data-semester><option value="">Select</option>${SEMESTERS.map((s) => `<option>${s}</option>`).join('')}</select></div>
      </div>
      <p class="hint">AI reads the PDF and organises modules and topics. Scanned PDFs with no selectable text are not supported yet.</p>`,
    footer: `<button class="btn" data-save>${icon('upload')} Upload &amp; extract</button>`
  });
  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const file = modal.body.querySelector('[data-file]').files[0];
    if (!file) return toast('Choose a PDF file.', 'error');
    const form = new FormData();
    form.append('document', file);
    form.append('subjectName', modal.body.querySelector('[data-name]').value.trim());
    form.append('scheme', modal.body.querySelector('[data-scheme]').value.trim());
    form.append('branch', modal.body.querySelector('[data-branch]').value.trim());
    form.append('semester', modal.body.querySelector('[data-semester]').value);
    const button = modal.footerEl.querySelector('[data-save]');
    setBusy(button, true, 'Extracting with AI…');
    try {
      const data = await api.upload('/api/syllabus/import', form);
      modal.close();
      if (data.requiresReview && data.extractedTextPreview) {
        const review = openModal({
          title: 'Review extracted text',
          body: `<p class="muted small mb-2">AI could not fully organise this PDF. Copy the text below and add modules manually.</p><pre class="textarea" style="white-space:pre-wrap;max-height:340px;overflow:auto">${escapeHtml(data.extractedTextPreview)}</pre>`,
          footer: '<button class="btn" data-close-modal>Done</button>'
        });
        review.footerEl.querySelector('[data-close-modal]').addEventListener('click', () => review.close());
      } else {
        toast(data.message || 'Syllabus imported.', 'success', 6000);
      }
      load(false);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error', 6000);
    }
  });
};

const openDetail = async (id) => {
  page.innerHTML = loadingBlock('Opening syllabus…');
  try {
    const { subject } = await api.get(`/api/syllabus/${id}`);
    state.selected = subject;
    renderDetail();
  } catch (error) {
    toast(error.message, 'error');
    state.selected = null;
    render();
  }
};

const renderDetail = () => {
  const subject = state.selected;
  page.innerHTML = `
    <div class="page-head">
      <div>
        <button class="btn ghost small mb-2" data-back>${icon('arrowLeft')} All syllabus</button>
        <div class="page-title">${escapeHtml(subject.name)}</div>
        <div class="page-subtitle">${[subject.code, subject.semester, subject.branch, subject.scheme].filter(Boolean).map(escapeHtml).join(' • ') || 'No metadata'}</div>
      </div>
      <div class="page-actions">
        <button class="btn ghost" data-add-module>${icon('plus')} Add module</button>
        <button class="btn danger" data-delete>${icon('trash')} Delete</button>
      </div>
    </div>

    <div class="card page-section">
      <div class="row-between mb-2"><span class="small" style="font-weight:600">Overall progress</span><span class="badge cyan">${subject.progress}%</span></div>
      <div class="progress"><span style="width:${subject.progress}%"></span></div>
      <div class="muted tiny mt-2">${subject.completedTopics} of ${subject.totalTopics} topics completed</div>
    </div>

    <div class="stack page-section">
      ${(subject.modules || [])
        .map(
          (module, index) => `
        <div class="card">
          <div class="card-head">
            <div>
              <div class="card-title">${escapeHtml(module.number ? `Module ${module.number} — ` : '')}${escapeHtml(module.title)}</div>
              <div class="card-sub">${(module.topics || []).filter((topic) => topic.completed).length}/${(module.topics || []).length} topics done</div>
            </div>
            <span class="badge" style="background:${colorFor(index)}22;color:${colorFor(index)}">${(module.topics || []).length} topics</span>
          </div>
          <div class="stack-sm">
            ${(module.topics || [])
              .map(
                (topic) => `
              <label class="list-row" style="cursor:pointer">
                <input type="checkbox" data-topic="${module._id}:${topic._id}" ${topic.completed ? 'checked' : ''} style="accent-color:var(--purple)" />
                <div class="row-main"><div class="row-title" style="${topic.completed ? 'text-decoration:line-through;opacity:.6' : ''}">${escapeHtml(topic.title)}</div></div>
              </label>`
              )
              .join('') || '<p class="muted small">No topics added to this module yet.</p>'}
          </div>
        </div>`
        )
        .join('') || emptyState({ iconName: 'syllabus', title: 'No modules yet', text: 'Add a module to start tracking topics.', action: '<button class="btn small" data-add-module>Add module</button>' })}
    </div>

    ${
      (subject.outcomes || []).length
        ? `<div class="card"><div class="card-head"><div><div class="card-title">Course outcomes</div><div class="card-sub">What you should be able to do</div></div></div><ul class="prose">${subject.outcomes.map((outcome) => `<li>${escapeHtml(outcome)}</li>`).join('')}</ul></div>`
        : ''
    }`;

  page.querySelector('[data-back]').addEventListener('click', () => {
    state.selected = null;
    history.replaceState(null, '', '/app/syllabus.html');
    render();
  });
  page.querySelectorAll('[data-add-module]').forEach((button) => button.addEventListener('click', addModule));
  page.querySelector('[data-delete]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Delete syllabus?', message: 'All modules and progress for this subject will be deleted.', confirmText: 'Delete' });
    if (!ok) return;
    try {
      await api.del(`/api/syllabus/${subject._id}`);
      toast('Syllabus deleted.', 'success');
      state.selected = null;
      load(false);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  page.querySelectorAll('[data-topic]').forEach((checkbox) => {
    checkbox.addEventListener('change', async () => {
      const [moduleId, topicId] = checkbox.dataset.topic.split(':');
      try {
        const { subject: updated } = await api.patch(`/api/syllabus/${subject._id}/modules/${moduleId}/topics/${topicId}`, {
          completed: checkbox.checked
        });
        state.selected = updated;
        renderDetail();
      } catch (error) {
        checkbox.checked = !checkbox.checked;
        toast(error.message, 'error');
      }
    });
  });
};

const addModule = async () => {
  const subject = state.selected;
  if (!subject) return;
  const modal = openModal({
    title: 'Add module',
    size: 'narrow',
    body: `
      <div class="field"><label class="label">Module title <span class="req">*</span></label><input class="input" data-title placeholder="e.g. Module 3 — Transactions" /></div>
      <div class="field"><label class="label">Topics <span class="muted tiny">(one per line)</span></label><textarea class="textarea" data-topics placeholder="ACID properties&#10;Concurrency control"></textarea></div>`,
    footer: `<button class="btn" data-save>${icon('check')} Add module</button>`
  });
  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const title = modal.body.querySelector('[data-title]').value.trim();
    if (!title) return toast('Enter a module title.', 'error');
    const topics = modal.body.querySelector('[data-topics]').value
      .split('\n')
      .map((topic) => topic.trim())
      .filter(Boolean)
      .map((topicTitle) => ({ title: topicTitle, completed: false }));
    const modules = [...(subject.modules || []).map((module) => ({ number: module.number, title: module.title, topics: module.topics })), { number: String((subject.modules || []).length + 1), title, topics }];
    try {
      const { subject: updated } = await api.patch(`/api/syllabus/${subject._id}`, { modules });
      state.selected = updated;
      modal.close();
      toast('Module added.', 'success');
      renderDetail();
    } catch (error) {
      toast(error.message, 'error');
    }
  });
};

const card = (subject, index) => `
  <button class="card card-hover" data-open="${subject._id}" style="text-align:left;cursor:pointer">
    <div class="row-between mb-2">
      <span class="badge" style="background:${colorFor(index)}22;color:${colorFor(index)}">${escapeHtml(subject.semester || 'Syllabus')}</span>
      <span class="badge ${subject.source === 'ai-extracted' ? 'pink' : 'muted'}">${subject.source === 'ai-extracted' ? 'AI extracted' : subject.source === 'upload' ? 'Uploaded' : 'Manual'}</span>
    </div>
    <div class="card-title">${escapeHtml(subject.name)}</div>
    <div class="card-sub mt-1">${[subject.code, subject.branch, subject.scheme].filter(Boolean).map(escapeHtml).join(' • ') || 'No metadata'}</div>
    <div class="row-between mt-3 mb-1"><span class="tiny muted">${subject.completedTopics}/${subject.totalTopics} topics</span><span class="tiny" style="font-weight:600">${subject.progress}%</span></div>
    <div class="progress thin"><span style="width:${subject.progress}%"></span></div>
  </button>`;

const render = () => {
  const query = state.query.toLowerCase();
  const filtered = state.subjects.filter(
    (subject) => !query || subject.name.toLowerCase().includes(query) || (subject.code || '').toLowerCase().includes(query)
  );
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Syllabus</div>
        <div class="page-subtitle">Keep every module and topic in one place</div>
      </div>
      <div class="page-actions">
        <button class="btn ghost" data-import>${icon('upload')} Import PDF</button>
        <button class="btn" data-add>${icon('plus')} Add syllabus</button>
      </div>
    </div>

    <div class="toolbar page-section">
      <div class="search-box">${icon('search', 16)}<input class="input" data-search placeholder="Search by name or code…" value="${escapeHtml(state.query)}" /></div>
      <span class="muted small">${state.subjects.length} syllabus${state.subjects.length === 1 ? '' : 'es'}</span>
    </div>

    <div class="grid grid-3">
      ${filtered.map(card).join('') || emptyState({ iconName: 'syllabus', title: 'No syllabus yet', text: 'Add your subjects manually or import a syllabus PDF to get started.', action: '<button class="btn small" data-add>Add syllabus</button>' })}
    </div>`;

  const search = page.querySelector('[data-search]');
  search.addEventListener('input', () => {
    state.query = search.value;
    clearTimeout(search._timer);
    search._timer = setTimeout(() => {
      render();
      const next = page.querySelector('[data-search]');
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }, 250);
  });
  page.querySelectorAll('[data-add]').forEach((button) => button.addEventListener('click', addModal));
  page.querySelectorAll('[data-import]').forEach((button) => button.addEventListener('click', importModal));
  page.querySelectorAll('[data-open]').forEach((button) => button.addEventListener('click', () => openDetail(button.dataset.open)));
};

const load = async (showLoader = true) => {
  if (showLoader) page.innerHTML = loadingBlock('Loading syllabus…');
  try {
    const [data, meta] = await Promise.all([api.get('/api/syllabus'), api.get('/api/syllabus/meta').catch(() => ({}))]);
    state.subjects = data.subjects;
    state.meta = meta;
    const id = new URLSearchParams(location.search).get('id');
    if (id) {
      await openDetail(id);
    } else {
      render();
    }
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
