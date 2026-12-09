import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, toast, setBusy, emptyState, loadingBlock } from '../ui.js';

const { page } = await mount({ title: 'Question Bank', subtitle: 'Collect, bookmark and master questions' });

const state = { subjects: [], questions: [], summary: {}, filters: { q: '', type: '', difficulty: '', bookmarked: false, subjectId: '' } };

const questionModal = (item = null) => {
  const isEdit = Boolean(item);
  const modal = openModal({
    title: isEdit ? 'Edit question' : 'Add question',
    body: `
      <div class="field"><label class="label">Question <span class="req">*</span></label><textarea class="textarea" data-question placeholder="Enter the question…">${escapeHtml(item?.question || '')}</textarea></div>
      <div class="field"><label class="label">Answer</label><textarea class="textarea" data-answer placeholder="Model answer or marking points…">${escapeHtml(item?.answer || '')}</textarea></div>
      <div class="field"><label class="label">Options <span class="muted tiny">(for MCQ, one per line)</span></label><textarea class="textarea" data-options placeholder="Option A&#10;Option B&#10;Option C">${escapeHtml((item?.options || []).join('\n'))}</textarea></div>
      <div class="form-row">
        <div class="field"><label class="label">Type</label><select class="select" data-type>${['mcq', 'short', 'descriptive', 'numerical'].map((type) => `<option value="${type}" ${item?.type === type ? 'selected' : ''}>${type}</option>`).join('')}</select></div>
        <div class="field"><label class="label">Difficulty</label><select class="select" data-difficulty>${['easy', 'medium', 'hard'].map((level) => `<option value="${level}" ${item?.difficulty === level ? 'selected' : ''}>${level}</option>`).join('')}</select></div>
        <div class="field"><label class="label">Marks</label><input class="input" type="number" min="1" max="100" value="${item?.marks || 3}" data-marks /></div>
      </div>
      <div class="form-row">
        <div class="field"><label class="label">Subject</label><select class="select" data-subject><option value="">No subject</option>${state.subjects.map((subject) => `<option value="${subject._id}" ${item?.subjectId === subject._id ? 'selected' : ''}>${escapeHtml(subject.name)}</option>`).join('')}</select></div>
        <div class="field"><label class="label">Module</label><input class="input" data-module placeholder="e.g. Module 2" value="${escapeHtml(item?.moduleName || '')}" /></div>
      </div>`,
    footer: `<button class="btn" data-save>${icon('check')} ${isEdit ? 'Save changes' : 'Add question'}</button>`
  });
  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const question = modal.body.querySelector('[data-question]').value.trim();
    if (question.length < 3) return toast('Enter the question.', 'error');
    const payload = {
      question,
      answer: modal.body.querySelector('[data-answer]').value.trim(),
      options: modal.body.querySelector('[data-options]').value.split('\n').map((option) => option.trim()).filter(Boolean),
      type: modal.body.querySelector('[data-type]').value,
      difficulty: modal.body.querySelector('[data-difficulty]').value,
      marks: Number(modal.body.querySelector('[data-marks]').value) || 3,
      subjectId: modal.body.querySelector('[data-subject]').value || null,
      moduleName: modal.body.querySelector('[data-module]').value.trim()
    };
    const button = modal.footerEl.querySelector('[data-save]');
    setBusy(button, true, 'Saving…');
    try {
      if (isEdit) await api.patch(`/api/question-bank/${item._id}`, payload);
      else await api.post('/api/question-bank', payload);
      toast(isEdit ? 'Question updated.' : 'Question added.', 'success');
      modal.close();
      load(false);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });
};

const render = () => {
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Question Bank</div>
        <div class="page-subtitle">${state.summary.bookmarked || 0} bookmarked · ${state.summary.completed || 0} completed</div>
      </div>
      <div class="page-actions"><button class="btn" data-add>${icon('plus')} Add question</button></div>
    </div>

    <div class="toolbar page-section">
      <div class="search-box">${icon('search', 16)}<input class="input" data-search placeholder="Search questions and answers…" value="${escapeHtml(state.filters.q)}" /></div>
      <select class="select" data-subject-filter><option value="">All subjects</option>${state.subjects.map((subject) => `<option value="${subject._id}" ${state.filters.subjectId === subject._id ? 'selected' : ''}>${escapeHtml(subject.name)}</option>`).join('')}</select>
      <select class="select" data-type-filter><option value="">All types</option>${['mcq', 'short', 'descriptive', 'numerical'].map((type) => `<option value="${type}" ${state.filters.type === type ? 'selected' : ''}>${type}</option>`).join('')}</select>
      <select class="select" data-difficulty-filter><option value="">Any difficulty</option>${['easy', 'medium', 'hard'].map((level) => `<option value="${level}" ${state.filters.difficulty === level ? 'selected' : ''}>${level}</option>`).join('')}</select>
      <button class="chip ${state.filters.bookmarked ? 'active' : ''}" data-bookmarked>${icon('star', 14)} Bookmarked</button>
    </div>

    <div class="stack">
      ${state.questions
        .map(
          (item) => `<div class="card">
            <div class="card-head">
              <div style="flex:1">
                <div class="flex mb-1" style="gap:6px;flex-wrap:wrap">
                  <span class="badge muted">${escapeHtml(item.type)}</span>
                  <span class="badge ${item.difficulty === 'hard' ? 'red' : item.difficulty === 'easy' ? 'green' : 'yellow'}">${escapeHtml(item.difficulty)}</span>
                  <span class="badge">${item.marks} marks</span>
                  ${item.moduleName ? `<span class="badge cyan">${escapeHtml(item.moduleName)}</span>` : ''}
                </div>
                <div class="card-title" style="${item.completed ? 'text-decoration:line-through;opacity:.65' : ''}">${escapeHtml(item.question)}</div>
              </div>
              <div class="row-actions">
                <button class="icon-btn" data-star="${item._id}" title="Bookmark" style="color:${item.bookmarked ? 'var(--yellow)' : 'inherit'}">${icon('star', 15)}</button>
                <button class="icon-btn" data-complete="${item._id}" title="Mark practised" style="color:${item.completed ? 'var(--green)' : 'inherit'}">${icon('check', 15)}</button>
                <button class="icon-btn" data-edit="${item._id}" title="Edit">${icon('edit', 14)}</button>
                <button class="icon-btn" data-del="${item._id}" title="Delete">${icon('trash', 14)}</button>
              </div>
            </div>
            ${(item.options || []).length ? `<div class="small muted mt-1">${item.options.map((option, index) => `${String.fromCharCode(65 + index)}. ${escapeHtml(option)}`).join(' &nbsp; ')}</div>` : ''}
            <details style="margin-top:8px"><summary class="tiny muted" style="cursor:pointer">Show answer</summary><p class="small mt-1">${escapeHtml(item.answer || 'No answer saved.')}</p></details>
          </div>`
        )
        .join('') || emptyState({ iconName: 'question-bank', title: 'No questions found', text: 'Add questions manually or change your filters.', action: '<button class="btn small" data-add>Add question</button>' })}
    </div>`;

  const search = page.querySelector('[data-search]');
  search.addEventListener('input', () => {
    state.filters.q = search.value;
    clearTimeout(search._timer);
    search._timer = setTimeout(() => {
      load(false);
      requestAnimationFrame(() => {
        const next = page.querySelector('[data-search]');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }, 300);
  });
  page.querySelector('[data-subject-filter]').addEventListener('change', (event) => {
    state.filters.subjectId = event.target.value;
    load(false);
  });
  page.querySelector('[data-type-filter]').addEventListener('change', (event) => {
    state.filters.type = event.target.value;
    load(false);
  });
  page.querySelector('[data-difficulty-filter]').addEventListener('change', (event) => {
    state.filters.difficulty = event.target.value;
    load(false);
  });
  page.querySelector('[data-bookmarked]').addEventListener('click', () => {
    state.filters.bookmarked = !state.filters.bookmarked;
    load(false);
  });
  page.querySelectorAll('[data-add]').forEach((button) => button.addEventListener('click', () => questionModal()));
  page.querySelectorAll('[data-star]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await api.patch(`/api/question-bank/${button.dataset.star}/bookmark`);
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  page.querySelectorAll('[data-complete]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await api.patch(`/api/question-bank/${button.dataset.complete}/complete`);
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  page.querySelectorAll('[data-edit]').forEach((button) => {
    button.addEventListener('click', () => {
      const item = state.questions.find((question) => question._id === button.dataset.edit);
      if (item) questionModal(item);
    });
  });
  page.querySelectorAll('[data-del]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Delete question?', message: 'This question will be removed from your bank.', confirmText: 'Delete' });
      if (!ok) return;
      try {
        await api.del(`/api/question-bank/${button.dataset.del}`);
        toast('Deleted.', 'success');
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const load = async (showLoader = true) => {
  if (showLoader) page.innerHTML = loadingBlock('Loading question bank…');
  const params = new URLSearchParams();
  Object.entries(state.filters).forEach(([key, value]) => {
    if (value && key !== 'bookmarked') params.set(key, value);
    if (key === 'bookmarked' && value) params.set('bookmarked', 'true');
  });
  try {
    const data = await api.get(`/api/question-bank?${params.toString()}`);
    state.questions = data.questions || [];
    state.summary = data.summary || {};
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

const init = async () => {
  try {
    const { subjects } = await api.get('/api/subjects');
    state.subjects = subjects || [];
  } catch {
    state.subjects = [];
  }
  await load();
};

init();
