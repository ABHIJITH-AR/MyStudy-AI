import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, toast, setBusy, emptyState, formatDate, loadingBlock } from '../ui.js';

const { page } = await mount({ title: 'Viva Practice', subtitle: 'Rehearse lab viva questions with AI feedback' });

const state = { subjects: [], sessions: [], session: null };

const startModal = () => {
  const modal = openModal({
    title: 'Start a viva session',
    body: `
      <div class="field"><label class="label">Subject <span class="req">*</span></label><select class="select" data-subject><option value="">Custom subject</option>${state.subjects.map((subject) => `<option value="${subject._id}" data-name="${escapeHtml(subject.name)}">${escapeHtml(subject.name)}</option>`).join('')}</select></div>
      <div class="field"><label class="label">Subject name <span class="req">*</span></label><input class="input" data-name placeholder="e.g. Database Management Systems" /></div>
      <div class="field"><label class="label">Experiment <span class="req">*</span></label><input class="input" data-experiment placeholder="e.g. Implementation of SQL joins" /></div>
      <div class="form-row">
        <div class="field"><label class="label">Questions</label><input class="input" type="number" min="1" max="20" value="5" data-count /></div>
        <div class="field"><label class="label">Language</label><select class="select" data-language><option value="en">English</option><option value="ml">Malayalam</option></select></div>
      </div>`,
    footer: `<button class="btn" data-start>${icon('sparkles')} Start viva</button>`
  });
  modal.body.querySelector('[data-subject]').addEventListener('change', (event) => {
    const option = event.target.selectedOptions[0];
    if (option?.dataset.name) modal.body.querySelector('[data-name]').value = option.dataset.name;
  });
  modal.footerEl.querySelector('[data-start]').addEventListener('click', async () => {
    const subjectName = modal.body.querySelector('[data-name]').value.trim();
    const experiment = modal.body.querySelector('[data-experiment]').value.trim();
    if (!subjectName) return toast('Enter the subject name.', 'error');
    if (!experiment) return toast('Enter the experiment name.', 'error');
    const button = modal.footerEl.querySelector('[data-start]');
    setBusy(button, true, 'Preparing questions…');
    try {
      const { session } = await api.post('/api/ai/viva', {
        subjectName,
        subjectId: modal.body.querySelector('[data-subject]').value || null,
        experiment,
        questionCount: Number(modal.body.querySelector('[data-count]').value) || 5,
        language: modal.body.querySelector('[data-language]').value
      });
      toast('Viva session ready.', 'success');
      modal.close();
      openSession(session._id);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error', 6000);
    }
  });
};

const openSession = async (id) => {
  page.innerHTML = loadingBlock('Loading viva session…');
  try {
    const { session } = await api.get(`/api/ai/viva/${id}`);
    state.session = session;
    renderSession();
  } catch (error) {
    toast(error.message, 'error');
    backToList();
  }
};

const renderSession = () => {
  const session = state.session;
  const completed = session.status === 'completed';
  page.innerHTML = `
    <div class="page-head">
      <div>
        <button class="btn ghost small mb-2" data-back>${icon('arrowLeft')} All sessions</button>
        <div class="page-title">${escapeHtml(session.experiment)}</div>
        <div class="page-subtitle">${escapeHtml(session.subjectName)} · ${session.questions.length} questions${completed ? ` · Score ${session.totalScore}/${session.maxScore}` : ''}</div>
      </div>
      <div class="page-actions">
        ${completed ? '' : `<button class="btn" data-evaluate>${icon('sparkles')} Evaluate answers</button>`}
        <button class="btn danger" data-del>${icon('trash')} Delete</button>
      </div>
    </div>

    ${completed && session.feedback ? `<div class="card page-section"><div class="card-head"><div><div class="card-title">Examiner feedback</div><div class="card-sub">Overall comments</div></div><span class="badge ${session.totalScore / session.maxScore >= 0.6 ? 'green' : 'red'}">${Math.round((session.totalScore / session.maxScore) * 100)}%</span></div><p class="small">${escapeHtml(session.feedback)}</p></div>` : ''}

    <div class="stack">
      ${session.questions
        .map((question, index) => {
          const evaluation = question.evaluation || {};
          const hasEvaluation = completed && evaluation.feedback;
          return `<div class="card">
            <div class="card-head"><div><div class="card-title">Q${index + 1}. ${escapeHtml(question.question)}</div>${hasEvaluation ? `<div class="card-sub">Score: ${evaluation.score}/${evaluation.maxScore}</div>` : '<div class="card-sub">Type your answer below</div>'}</div>${hasEvaluation ? `<span class="badge ${evaluation.score >= evaluation.maxScore * 0.6 ? 'green' : 'yellow'}">${evaluation.score}/${evaluation.maxScore}</span>` : ''}</div>
            ${
              completed
                ? `<div class="small"><strong>Your answer:</strong> ${escapeHtml(question.studentAnswer || 'No answer submitted.')}</div>
                   ${hasEvaluation ? `<div class="mt-2 small"><strong>Feedback:</strong> ${escapeHtml(evaluation.feedback)}</div>
                   ${(evaluation.missingPoints || []).length ? `<div class="mt-2"><div class="tiny" style="color:var(--yellow);font-weight:700">Missing points</div><ul class="prose">${evaluation.missingPoints.map((point) => `<li>${escapeHtml(point)}</li>`).join('')}</ul></div>` : ''}
                   <details class="mt-2"><summary class="tiny muted" style="cursor:pointer">Model answer</summary><p class="small mt-1">${escapeHtml(evaluation.correctAnswer || question.expectedAnswer)}</p></details>` : ''}`
                : `<textarea class="textarea" data-answer="${index}" placeholder="Write your answer…">${escapeHtml(question.studentAnswer || '')}</textarea>`
            }
          </div>`;
        })
        .join('')}
    </div>

    ${completed ? '' : `<div class="page-section"><button class="btn wide" data-evaluate>${icon('sparkles')} Save answers &amp; evaluate</button><p class="hint center mt-2">The AI examiner will score each answer out of 10.</p></div>`}`;

  page.querySelector('[data-back]').addEventListener('click', backToList);
  page.querySelectorAll('[data-evaluate]').forEach((button) => button.addEventListener('click', () => evaluate(button)));
  page.querySelector('[data-del]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Delete viva session?', message: 'This session and its feedback will be deleted.', confirmText: 'Delete' });
    if (!ok) return;
    try {
      await api.del(`/api/ai/viva/${session._id}`);
      toast('Session deleted.', 'success');
      backToList();
    } catch (error) {
      toast(error.message, 'error');
    }
  });
};

const evaluate = async (button) => {
  const session = state.session;
  setBusy(button, true, 'Evaluating…');
  try {
    for (const textarea of [...page.querySelectorAll('[data-answer]')]) {
      const index = Number(textarea.dataset.answer);
      if ((session.questions[index].studentAnswer || '') !== textarea.value) {
        await api.patch(`/api/ai/viva/${session._id}/answer`, { index, answer: textarea.value });
      }
    }
    const { session: evaluated } = await api.post(`/api/ai/viva/${session._id}/evaluate`);
    state.session = evaluated;
    toast('Evaluation complete.', 'success');
    renderSession();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    setBusy(button, false);
    toast(error.message, 'error', 6000);
  }
};

const backToList = () => {
  state.session = null;
  load(false);
};

const render = () => {
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Viva Practice</div>
        <div class="page-subtitle">Practice lab viva with an AI examiner</div>
      </div>
      <div class="page-actions"><button class="btn" data-new>${icon('plus')} Start viva</button></div>
    </div>

    <div class="grid grid-3 page-section">
      ${state.sessions
        .map(
          (session) => `<button class="card card-hover" data-open="${session._id}" style="text-align:left;cursor:pointer">
            <div class="row-between mb-2">
              <span class="badge ${session.status === 'completed' ? 'green' : 'cyan'}">${session.status === 'completed' ? 'Completed' : 'In progress'}</span>
              <span class="tiny muted">${formatDate(session.createdAt)}</span>
            </div>
            <div class="card-title">${escapeHtml(session.experiment)}</div>
            <div class="card-sub mt-1">${escapeHtml(session.subjectName)}</div>
            ${session.status === 'completed' ? `<div class="row-between mt-3"><span class="tiny muted">Score</span><span class="badge">${session.totalScore}/${session.maxScore}</span></div>` : '<div class="hint mt-3">Continue practice</div>'}
          </button>`
        )
        .join('') || emptyState({ iconName: 'viva', title: 'No viva sessions yet', text: 'Start a viva session and practice answering like a real lab exam.', action: '<button class="btn small" data-new>Start viva</button>' })}
    </div>`;

  page.querySelectorAll('[data-new]').forEach((button) => button.addEventListener('click', startModal));
  page.querySelectorAll('[data-open]').forEach((button) => button.addEventListener('click', () => openSession(button.dataset.open)));
};

const load = async (showLoader = true) => {
  if (showLoader) page.innerHTML = loadingBlock('Loading viva sessions…');
  try {
    const data = await api.get('/api/ai/viva');
    state.sessions = data.sessions || [];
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
