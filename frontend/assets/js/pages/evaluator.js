import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, toast, setBusy, emptyState, markdown, formatDate } from '../ui.js';

const { page } = await mount({ title: 'Answer Evaluator', subtitle: 'AI examiner feedback for your answers' });

const state = { subjects: [], history: [], result: null };

const listBlock = (title, items, color) =>
  items && items.length
    ? `<div class="mt-2"><div class="tiny" style="font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:${color}">${escapeHtml(title)}</div><ul class="prose" style="margin-top:6px">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>`
    : '';

const resultHtml = (evaluation) => {
  const result = evaluation.result || {};
  return `
    <div class="card">
      <div class="card-head">
        <div><div class="card-title">Evaluation result</div><div class="card-sub">${formatDate(evaluation.createdAt)}</div></div>
        <span class="badge ${result.accuracy >= 60 ? 'green' : 'red'}">${Math.round(result.accuracy || 0)}% accuracy</span>
      </div>
      <div class="grid grid-2">
        <div class="stat-card" style="box-shadow:none;border:1px solid var(--border)"><div class="stat-value">${result.marksObtained}<span style="font-size:14px;color:var(--muted)"> / ${evaluation.maxMarks}</span></div><div class="stat-label">Marks obtained</div></div>
        <div class="stat-card" style="box-shadow:none;border:1px solid var(--border)"><div class="stat-value">${Math.round(result.accuracy || 0)}%</div><div class="stat-label">Accuracy</div></div>
      </div>
      ${listBlock('What you got right', result.correctPoints, 'var(--green)')}
      ${listBlock('Missing points', result.missingPoints, 'var(--yellow)')}
      ${listBlock('Mistakes to fix', result.mistakes, 'var(--red)')}
      ${listBlock('Suggestions', result.suggestions, 'var(--cyan)')}
      ${result.idealAnswer ? `<details class="mt-3"><summary style="cursor:pointer;font-weight:600">View model answer</summary><div class="prose mt-2">${markdown(result.idealAnswer)}</div></details>` : ''}
    </div>`;
};

const openEvaluation = async (id) => {
  try {
    const { evaluation } = await api.get(`/api/ai/evaluations/${id}`);
    const modal = openModal({ title: 'Evaluation details', body: `<div class="mb-2"><div class="tiny muted">Question</div><p class="small">${escapeHtml(evaluation.question)}</p></div>${resultHtml(evaluation)}`, footer: '<button class="btn" data-close-modal>Close</button>' });
    modal.footerEl.querySelector('[data-close-modal]').addEventListener('click', () => modal.close());
  } catch (error) {
    toast(error.message, 'error');
  }
};

const render = () => {
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Answer Evaluator</div>
        <div class="page-subtitle">Submit an answer and get examiner-style feedback</div>
      </div>
    </div>

    <div class="grid page-section" style="grid-template-columns:1.05fr .95fr;align-items:start">
      <div class="card">
        <div class="card-head"><div><div class="card-title">New evaluation</div><div class="card-sub">Paste the question and your answer</div></div>${icon('evaluator')}</div>
        <div class="field"><label class="label">Question <span class="req">*</span></label><textarea class="textarea" data-question placeholder="e.g. Explain the ACID properties of transactions."></textarea></div>
        <div class="field"><label class="label">Reference answer <span class="muted tiny">(optional)</span></label><textarea class="textarea" data-reference placeholder="Paste a model answer or marking scheme if you have one"></textarea></div>
        <div class="field"><label class="label">Your answer <span class="req">*</span></label><textarea class="textarea" data-answer placeholder="Write or paste your answer here…" style="min-height:140px"></textarea></div>
        <div class="form-row">
          <div class="field"><label class="label">Maximum marks</label><input class="input" type="number" min="1" max="200" value="10" data-marks /></div>
          <div class="field"><label class="label">Subject</label><select class="select" data-subject><option value="">No subject</option>${state.subjects.map((subject) => `<option value="${subject._id}">${escapeHtml(subject.name)}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label class="label">Feedback language</label><select class="select" data-language><option value="en">English</option><option value="ml">Malayalam</option></select></div>
        <button class="btn wide" data-evaluate>${icon('sparkles')} Evaluate with AI</button>
      </div>

      <div data-result>${state.result ? resultHtml(state.result) : `<div class="card">${emptyState({ iconName: 'evaluator', title: 'No evaluation yet', text: 'Submit an answer to see marks, missing points and examiner suggestions.' })}</div>`}</div>
    </div>

    <div class="card">
      <div class="card-head"><div><div class="card-title">Recent evaluations</div><div class="card-sub">Your past submissions</div></div><span class="badge muted">${state.history.length}</span></div>
      <div class="stack-sm">
        ${state.history
          .map(
            (evaluation) => `<div class="list-row">
              <div class="row-icon">${icon('evaluator')}</div>
              <div class="row-main"><div class="row-title">${escapeHtml(evaluation.question.slice(0, 110))}</div><div class="row-sub">${formatDate(evaluation.createdAt)} · ${evaluation.result?.marksObtained}/${evaluation.maxMarks} marks</div></div>
              <div class="row-actions">
                <button class="icon-btn" data-view="${evaluation._id}" title="View">${icon('eye', 14)}</button>
                <button class="icon-btn" data-del="${evaluation._id}" title="Delete">${icon('trash', 14)}</button>
              </div>
            </div>`
          )
          .join('') || '<p class="muted small">No past evaluations.</p>'}
      </div>
    </div>`;

  page.querySelector('[data-evaluate]').addEventListener('click', async (event) => {
    const question = page.querySelector('[data-question]').value.trim();
    const studentAnswer = page.querySelector('[data-answer]').value.trim();
    if (question.length < 3) return toast('Enter the question.', 'error');
    if (studentAnswer.length < 3) return toast('Enter your answer.', 'error');
    const button = event.currentTarget;
    setBusy(button, true, 'Evaluating…');
    try {
      const { evaluation } = await api.post('/api/ai/evaluate', {
        question,
        referenceAnswer: page.querySelector('[data-reference]').value.trim(),
        studentAnswer,
        maxMarks: Number(page.querySelector('[data-marks]').value) || 10,
        subjectId: page.querySelector('[data-subject]').value || null,
        language: page.querySelector('[data-language]').value
      });
      state.result = evaluation;
      toast('Evaluation complete.', 'success');
      await loadHistory();
      render();
      page.querySelector('[data-result]').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error', 6000);
    }
  });
  page.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => openEvaluation(button.dataset.view)));
  page.querySelectorAll('[data-del]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Delete evaluation?', message: 'This evaluation will be permanently removed.', confirmText: 'Delete' });
      if (!ok) return;
      try {
        await api.del(`/api/ai/evaluations/${button.dataset.del}`);
        toast('Deleted.', 'success');
        loadHistory().then(render);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const loadHistory = async () => {
  try {
    const data = await api.get('/api/ai/evaluations');
    state.history = data.evaluations || [];
  } catch {
    state.history = [];
  }
};

const load = async () => {
  try {
    const [subjectsData] = await Promise.all([api.get('/api/subjects')]);
    state.subjects = subjectsData.subjects || [];
    await loadHistory();
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
