import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, toast, setBusy, formatDate } from '../ui.js';

const { page } = await mount({ title: 'Question Paper', subtitle: 'Generate exam-style papers with answer keys' });

const state = { subjects: [], papers: [] };
const TYPES = ['MCQ', 'Short Answer', 'Descriptive', 'Numerical'];

const paperHtml = (paper) => `
  <div class="card">
    <div class="center" style="padding:6px 0 14px;border-bottom:1px solid var(--border);margin-bottom:14px">
      <div style="font-weight:700;font-size:18px">${escapeHtml(paper.title)}</div>
      <div class="muted small mt-1">${[paper.subjectName, paper.semester, paper.module].filter(Boolean).map(escapeHtml).join(' • ')}</div>
      <div class="muted tiny mt-1">Maximum marks: ${paper.totalMarks} · Difficulty: ${escapeHtml(paper.difficulty || 'medium')}</div>
    </div>
    ${(paper.instructions || []).length ? `<ol class="small muted" style="padding-left:18px">${paper.instructions.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>` : ''}
    <div class="stack-sm mt-2">
      ${(paper.questions || [])
        .map(
          (question) => `<div class="list-row" style="align-items:flex-start">
            <div class="row-main">
              <div class="row-title">${question.number}. ${escapeHtml(question.question)} <span class="badge muted">${question.marks} marks</span></div>
              ${(question.options || []).length ? `<div class="row-sub">${question.options.map((option, index) => `${String.fromCharCode(65 + index)}. ${escapeHtml(option)}`).join(' &nbsp; ')}</div>` : ''}
              <details style="margin-top:6px"><summary class="tiny muted" style="cursor:pointer">Answer key</summary><p class="small mt-1">${escapeHtml(question.answer || 'No answer provided.')}</p></details>
            </div>
          </div>`
        )
        .join('')}
    </div>
  </div>`;

const viewPaper = async (id) => {
  try {
    const { paper } = await api.get(`/api/ai/question-papers/${id}`);
    const modal = openModal({
      title: paper.title,
      body: paperHtml(paper),
      footer: `<button class="btn ghost" data-print>${icon('download')} Print / Save PDF</button><button class="btn" data-close-modal>Close</button>`
    });
    modal.footerEl.querySelector('[data-close-modal]').addEventListener('click', () => modal.close());
    modal.footerEl.querySelector('[data-print]').addEventListener('click', () => {
      document.body.classList.add('printing-paper');
      window.print();
      setTimeout(() => document.body.classList.remove('printing-paper'), 500);
    });
  } catch (error) {
    toast(error.message, 'error');
  }
};

const render = () => {
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Question Paper</div>
        <div class="page-subtitle">Create balanced question papers in seconds</div>
      </div>
    </div>

    <div class="grid page-section" style="grid-template-columns:1fr 1fr;align-items:start">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Generate a paper</div><div class="card-sub">Tune difficulty, marks and question types</div></div></div>
        <div class="form-row">
          <div class="field"><label class="label">Subject</label><select class="select" data-subject><option value="">Custom subject</option>${state.subjects.map((subject) => `<option value="${subject._id}" data-name="${escapeHtml(subject.name)}" data-semester="${escapeHtml(subject.semester || '')}">${escapeHtml(subject.name)}</option>`).join('')}</select></div>
          <div class="field"><label class="label">Subject name <span class="req">*</span></label><input class="input" data-name placeholder="e.g. Operating Systems" /></div>
        </div>
        <div class="form-row">
          <div class="field"><label class="label">Semester</label><input class="input" data-semester placeholder="e.g. S5" /></div>
          <div class="field"><label class="label">Module</label><input class="input" data-module placeholder="e.g. All modules" value="All modules" /></div>
        </div>
        <div class="form-row">
          <div class="field"><label class="label">Total marks</label><input class="input" type="number" min="5" max="500" value="50" data-total /></div>
          <div class="field"><label class="label">Questions</label><input class="input" type="number" min="1" max="50" value="10" data-count /></div>
          <div class="field"><label class="label">Difficulty</label><select class="select" data-difficulty><option value="easy">Easy</option><option value="medium" selected>Medium</option><option value="hard">Hard</option><option value="mixed">Mixed</option></select></div>
        </div>
        <div class="field"><label class="label">Question types</label><div class="flex" style="flex-wrap:wrap;gap:8px">${TYPES.map((type) => `<label class="chip"><input type="checkbox" data-type value="${type}" ${type === 'Short Answer' || type === 'Descriptive' ? 'checked' : ''} style="margin-right:6px" />${type}</label>`).join('')}</div></div>
        <div class="field"><label class="label">Language</label><select class="select" data-language><option value="en">English</option><option value="ml">Malayalam</option></select></div>
        <button class="btn wide" data-generate>${icon('sparkles')} Generate question paper</button>
      </div>

      <div class="card">
        <div class="card-head"><div><div class="card-title">How it works</div><div class="card-sub">Balanced papers, ready to print</div></div></div>
        <div class="stack-sm">
          <div class="list-row"><div class="row-icon">${icon('question-paper')}</div><div class="row-main"><div class="row-title">AI sets the paper</div><div class="row-sub">Questions are distributed across your selected types and marks.</div></div></div>
          <div class="list-row"><div class="row-icon">${icon('check')}</div><div class="row-main"><div class="row-title">Answer key included</div><div class="row-sub">Every question comes with a model answer you can reveal.</div></div></div>
          <div class="list-row"><div class="row-icon">${icon('download')}</div><div class="row-main"><div class="row-title">Print or save as PDF</div><div class="row-sub">Use your browser's print dialog to export a clean copy.</div></div></div>
        </div>
        <p class="hint mt-3">Tip: AI-generated questions may occasionally be imperfect — review before your exam.</p>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div><div class="card-title">Saved papers</div><div class="card-sub">Recently generated question papers</div></div><span class="badge muted">${state.papers.length}</span></div>
      <div class="stack-sm">
        ${state.papers
          .map(
            (paper) => `<div class="list-row">
              <div class="row-icon">${icon('question-paper')}</div>
              <div class="row-main"><div class="row-title">${escapeHtml(paper.title)}</div><div class="row-sub">${escapeHtml(paper.subjectName)} · ${paper.questionCount} questions · ${paper.totalMarks} marks · ${formatDate(paper.createdAt)}</div></div>
              <div class="row-actions">
                <button class="btn ghost small" data-view="${paper._id}">View</button>
                <button class="icon-btn" data-del="${paper._id}" title="Delete">${icon('trash', 14)}</button>
              </div>
            </div>`
          )
          .join('') || '<p class="muted small">No papers yet. Generate your first paper.</p>'}
      </div>
    </div>`;

  page.querySelector('[data-subject]').addEventListener('change', (event) => {
    const option = event.target.selectedOptions[0];
    if (option?.dataset.name) {
      page.querySelector('[data-name]').value = option.dataset.name;
      if (option.dataset.semester) page.querySelector('[data-semester]').value = option.dataset.semester;
    }
  });

  page.querySelector('[data-generate]').addEventListener('click', async (event) => {
    const subjectName = page.querySelector('[data-name]').value.trim();
    const questionTypes = [...page.querySelectorAll('[data-type]:checked')].map((input) => input.value);
    if (!subjectName) return toast('Enter a subject name.', 'error');
    if (!questionTypes.length) return toast('Select at least one question type.', 'error');
    const button = event.currentTarget;
    setBusy(button, true, 'Setting your paper…');
    try {
      const { paper } = await api.post('/api/ai/question-paper', {
        subjectName,
        subjectId: page.querySelector('[data-subject]').value || null,
        semester: page.querySelector('[data-semester]').value.trim(),
        module: page.querySelector('[data-module]').value.trim(),
        difficulty: page.querySelector('[data-difficulty]').value,
        totalMarks: Number(page.querySelector('[data-total]').value) || 50,
        questionCount: Number(page.querySelector('[data-count]').value) || 10,
        questionTypes,
        language: page.querySelector('[data-language]').value
      });
      toast('Question paper generated.', 'success');
      setBusy(button, false);
      await loadPapers();
      render();
      viewPaper(paper._id);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error', 6000);
    }
  });
  page.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => viewPaper(button.dataset.view)));
  page.querySelectorAll('[data-del]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Delete paper?', message: 'This question paper will be deleted.', confirmText: 'Delete' });
      if (!ok) return;
      try {
        await api.del(`/api/ai/question-papers/${button.dataset.del}`);
        toast('Deleted.', 'success');
        loadPapers().then(render);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const loadPapers = async () => {
  const data = await api.get('/api/ai/question-papers');
  state.papers = data.papers || [];
};

const load = async () => {
  try {
    const [subjectsData] = await Promise.all([api.get('/api/subjects'), loadPapers()]);
    state.subjects = subjectsData.subjects || [];
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
