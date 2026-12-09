import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, toast, setBusy, emptyState, formatDate, qs } from '../ui.js';

const { page } = await mount({ title: 'Quizzes', subtitle: 'Practice and test your recall' });

const state = { view: 'list', quizzes: [], subjects: [], quiz: null, answers: {}, submitting: false, timer: null, remaining: 0 };
const difficultyBadge = { easy: 'green', medium: 'yellow', hard: 'red', mixed: 'cyan' };

const stopTimer = () => {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
};

const openGenerate = () => {
  const modal = openModal({
    title: 'Generate a quiz',
    body: `
      <div class="form-row">
        <div class="field">
          <label class="label">Subject <span class="req">*</span></label>
          <input class="input" data-subject placeholder="e.g. Operating Systems" list="quiz-subjects" />
          <datalist id="quiz-subjects">${state.subjects.map((subject) => `<option value="${escapeHtml(subject.name)}"></option>`).join('')}</datalist>
        </div>
        <div class="field">
          <label class="label">Module <span class="muted tiny">(optional)</span></label>
          <input class="input" data-module placeholder="e.g. Module 3" />
        </div>
      </div>
      <div class="field">
        <label class="label">Focus topic <span class="muted tiny">(optional)</span></label>
        <input class="input" data-topic placeholder="e.g. Deadlocks and scheduling" />
      </div>
      <div class="form-row">
        <div class="field">
          <label class="label">Questions</label>
          <select class="select" data-count><option>5</option><option selected>8</option><option>10</option><option>12</option><option>15</option></select>
        </div>
        <div class="field">
          <label class="label">Difficulty</label>
          <select class="select" data-difficulty><option value="easy">Easy</option><option value="medium">Medium</option><option value="mixed" selected>Mixed</option><option value="hard">Hard</option></select>
        </div>
      </div>
      <div class="form-row">
        <div class="field">
          <label class="label">Language</label>
          <select class="select" data-language><option value="en">English</option><option value="ml">Malayalam</option></select>
        </div>
        <div class="field">
          <label class="label">Time limit</label>
          <select class="select" data-time><option value="0">No limit</option><option value="5">5 minutes</option><option value="10">10 minutes</option><option value="15">15 minutes</option><option value="20">20 minutes</option></select>
        </div>
      </div>`,
    footer: `<button class="btn" data-generate>${icon('sparkles')} Generate quiz</button>`
  });
  modal.footerEl.querySelector('[data-generate]').addEventListener('click', async () => {
    const subjectName = modal.body.querySelector('[data-subject]').value.trim();
    if (!subjectName) {
      toast('Enter a subject name.', 'error');
      return;
    }
    const match = state.subjects.find((subject) => subject.name.toLowerCase() === subjectName.toLowerCase());
    const button = modal.footerEl.querySelector('[data-generate]');
    setBusy(button, true, 'Creating quiz…');
    try {
      const data = await api.post('/api/quizzes/generate', {
        subjectName,
        moduleName: modal.body.querySelector('[data-module]').value.trim(),
        topic: modal.body.querySelector('[data-topic]').value.trim(),
        numQuestions: Number(modal.body.querySelector('[data-count]').value),
        difficulty: modal.body.querySelector('[data-difficulty]').value,
        language: modal.body.querySelector('[data-language]').value,
        timeLimitMinutes: Number(modal.body.querySelector('[data-time]').value),
        subjectId: match?._id || null
      });
      modal.close();
      toast('Quiz generated.', 'success');
      startQuiz(data.quiz._id);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error', 6000);
    }
  });
};

const startQuiz = async (quizId) => {
  page.innerHTML = '<div class="loading-block"><span class="spinner"></span>Loading quiz…</div>';
  try {
    const data = await api.get(`/api/quizzes/${quizId}`);
    state.quiz = data.quiz;
    state.answers = {};
    state.view = 'take';
    state.remaining = (data.quiz.timeLimitMinutes || 0) * 60;
    stopTimer();
    renderQuiz();
    if (state.remaining > 0) {
      state.timer = setInterval(() => {
        state.remaining -= 1;
        const badge = page.querySelector('[data-timer]');
        if (badge) {
          const m = Math.floor(state.remaining / 60);
          const s = String(state.remaining % 60).padStart(2, '0');
          badge.textContent = `${m}:${s}`;
          badge.className = `badge ${state.remaining < 60 ? 'red' : 'cyan'}`;
        }
        if (state.remaining <= 0) {
          stopTimer();
          submitQuiz();
        }
      }, 1000);
    }
  } catch (error) {
    toast(error.message, 'error');
    renderList();
  }
};

const submitQuiz = async () => {
  if (state.submitting) return;
  state.submitting = true;
  stopTimer();
  try {
    const answers = Object.entries(state.answers).map(([questionId, answer]) => ({ questionId, answer }));
    const data = await api.post(`/api/quizzes/${state.quiz._id}/attempt`, { answers });
    state.result = data;
    state.view = 'result';
    renderResult();
    toast(`You scored ${data.score}/${data.maxScore}.`, data.percentage >= 60 ? 'success' : 'info');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    state.submitting = false;
  }
};

const renderQuiz = () => {
  const quiz = state.quiz;
  const answered = Object.keys(state.answers).length;
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">${escapeHtml(quiz.title)}</div>
        <div class="page-subtitle">${escapeHtml(quiz.subjectName || '')}${quiz.moduleName ? ` · ${escapeHtml(quiz.moduleName)}` : ''} · ${quiz.questions.length} questions</div>
      </div>
      <div class="page-actions">
        ${quiz.timeLimitMinutes ? `<span class="badge cyan" data-timer>${quiz.timeLimitMinutes}:00</span>` : ''}
        <button class="btn ghost" data-exit>Exit</button>
      </div>
    </div>
    <div class="progress mb-3"><span data-progress style="width:${(answered / quiz.questions.length) * 100}%"></span></div>
    <div class="stack">
      ${quiz.questions
        .map(
          (question, index) => `<div class="card" data-question="${question._id}">
            <div class="row-between mb-2">
              <span class="badge muted">Question ${index + 1} of ${quiz.questions.length}</span>
              <span class="badge pink">${question.marks} mark${question.marks === 1 ? '' : 's'}</span>
            </div>
            <p style="font-size:14.5px;font-weight:600;line-height:1.6">${escapeHtml(question.question)}</p>
            <div class="stack-sm mt-2">
              ${
                question.type === 'short'
                  ? `<textarea class="textarea" data-short="${question._id}" placeholder="Type your answer…"></textarea>`
                  : (question.options || []).map(
                      (option, optionIndex) => `<button class="quiz-option ${state.answers[question._id] === option ? 'selected' : ''}" data-answer="${question._id}" data-value="${escapeHtml(option)}">
                        <span class="qo-letter">${String.fromCharCode(65 + optionIndex)}</span>
                        <span>${escapeHtml(option)}</span>
                      </button>`
                    ).join('')
              }
            </div>
          </div>`
        )
        .join('')}
    </div>
    <div class="flex mt-3" style="justify-content:flex-end">
      <button class="btn" data-submit>${icon('check')} Submit quiz</button>
    </div>`;

  page.querySelectorAll('[data-answer]').forEach((button) => {
    button.addEventListener('click', () => {
      const questionId = button.dataset.answer;
      state.answers[questionId] = button.dataset.value;
      page.querySelectorAll(`[data-answer="${questionId}"]`).forEach((item) => item.classList.toggle('selected', item === button));
      const quizEl = page.querySelector('[data-progress]');
      quizEl.style.width = `${(Object.keys(state.answers).length / quiz.questions.length) * 100}%`;
    });
  });
  page.querySelectorAll('[data-short]').forEach((textarea) => {
    textarea.addEventListener('input', () => {
      state.answers[textarea.dataset.short] = textarea.value;
      page.querySelector('[data-progress]').style.width = `${(Object.keys(state.answers).length / quiz.questions.length) * 100}%`;
    });
  });
  page.querySelector('[data-submit]').addEventListener('click', async () => {
    const unanswered = quiz.questions.length - Object.keys(state.answers).length;
    const ok = await confirmDialog({
      title: 'Submit quiz?',
      message: unanswered > 0 ? `${unanswered} question${unanswered === 1 ? ' is' : 's are'} unanswered. Submit anyway?` : 'You answered every question. Submit and see your score?',
      confirmText: 'Submit quiz',
      danger: false
    });
    if (ok) submitQuiz();
  });
  page.querySelector('[data-exit]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Leave quiz?', message: 'Your progress will be lost.', confirmText: 'Leave quiz' });
    if (ok) {
      stopTimer();
      state.view = 'list';
      renderList();
      load();
    }
  });
};

const renderResult = () => {
  const result = state.result;
  const passed = result.percentage >= 60;
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Quiz results</div>
        <div class="page-subtitle">${escapeHtml(state.quiz.title)}</div>
      </div>
      <div class="page-actions"><button class="btn ghost" data-back>Back to quizzes</button><button class="btn" data-retry>${icon('refresh')} Try again</button></div>
    </div>
    <div class="card center mb-3" style="padding:34px">
      <div class="stat-icon" style="margin:0 auto 14px;width:56px;height:56px;border-radius:18px;color:${passed ? 'var(--green)' : 'var(--yellow)'}">${icon(passed ? 'check' : 'target', 26)}</div>
      <div style="font-size:44px;font-weight:700;letter-spacing:-0.04em">${result.percentage}%</div>
      <p class="muted">You scored ${result.score} out of ${result.maxScore} marks</p>
      <div class="progress mt-3" style="max-width:420px;margin-left:auto;margin-right:auto"><span style="width:${result.percentage}%"></span></div>
      <p class="muted small mt-3">${passed ? 'Great job! Review the explanations below to lock it in.' : 'Keep practising — review the explanations below and try again.'}</p>
    </div>
    <h3 style="font-size:16px;margin-bottom:12px">Answer review</h3>
    <div class="stack-sm">
      ${result.review
        .map(
          (item, index) => `<div class="card">
            <div class="row-between mb-1">
              <span class="badge ${item.correct ? 'green' : 'red'}">${item.correct ? 'Correct' : 'Incorrect'}</span>
              <span class="muted tiny">Q${index + 1}</span>
            </div>
            <p style="font-weight:600;font-size:13.5px">${escapeHtml(item.question)}</p>
            <div class="small mt-2">Your answer: <span style="color:${item.correct ? 'var(--green)' : 'var(--red)'}">${escapeHtml(item.answer || 'Not answered')}</span></div>
            ${!item.correct ? `<div class="small mt-1">Correct answer: <span style="color:var(--green)">${escapeHtml(item.correctAnswer)}</span></div>` : ''}
            ${item.explanation ? `<p class="muted small mt-2" style="border-top:1px solid var(--border);padding-top:10px">${escapeHtml(item.explanation)}</p>` : ''}
          </div>`
        )
        .join('')}
    </div>`;
  page.querySelector('[data-back]').addEventListener('click', () => {
    state.view = 'list';
    load();
  });
  page.querySelector('[data-retry]').addEventListener('click', () => startQuiz(state.quiz._id));
};

const renderList = () => {
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Quizzes</div>
        <div class="page-subtitle">${state.quizzes.length} quiz${state.quizzes.length === 1 ? '' : 'zes'} · AI-generated practice tests</div>
      </div>
      <div class="page-actions"><button class="btn" data-generate>${icon('sparkles')} Generate quiz</button></div>
    </div>
    <div class="grid grid-3">
      ${state.quizzes
        .map(
          (quiz) => `<div class="card card-hover">
            <div class="row-between mb-2">
              <span class="badge ${difficultyBadge[quiz.difficulty] || 'muted'}">${escapeHtml(quiz.difficulty)}</span>
              ${quiz.bestScore ? `<span class="badge green">${quiz.bestScore}% best</span>` : '<span class="badge muted">Not attempted</span>'}
            </div>
            <div class="card-title">${escapeHtml(quiz.title)}</div>
            <div class="card-sub">${escapeHtml(quiz.subjectName || 'General')}${quiz.moduleName ? ` · ${escapeHtml(quiz.moduleName)}` : ''}</div>
            <div class="muted tiny mt-2">${quiz.questionCount} questions · ${quiz.attemptCount} attempt${quiz.attemptCount === 1 ? '' : 's'} · ${formatDate(quiz.createdAt)}</div>
            <div class="flex mt-3">
              <button class="btn small" data-start="${quiz.id}">${icon('play', 13)} Start</button>
              <button class="icon-btn" style="margin-left:auto" data-del="${quiz.id}" title="Delete quiz">${icon('trash', 15)}</button>
            </div>
          </div>`
        )
        .join('') ||
      emptyState({
        iconName: 'quiz',
        title: 'No quizzes yet',
        text: 'Generate a quiz from any subject or module and test yourself in minutes.',
        action: '<button class="btn" data-generate>Generate your first quiz</button>'
      })}
    </div>`;

  page.querySelectorAll('[data-generate]').forEach((button) => button.addEventListener('click', openGenerate));
  page.querySelectorAll('[data-start]').forEach((button) => button.addEventListener('click', () => startQuiz(button.dataset.start)));
  page.querySelectorAll('[data-del]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Delete quiz?', message: 'The quiz and its attempts will be removed.', confirmText: 'Delete quiz' });
      if (!ok) return;
      try {
        await api.del(`/api/quizzes/${button.dataset.del}`);
        toast('Quiz deleted.', 'success');
        load();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const load = async () => {
  page.innerHTML = '<div class="loading-block"><span class="spinner"></span>Loading quizzes…</div>';
  try {
    const [quizData, subjectData] = await Promise.all([api.get('/api/quizzes'), api.get('/api/subjects')]);
    state.quizzes = quizData.quizzes;
    state.subjects = subjectData.subjects;
    renderList();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
void qs;
