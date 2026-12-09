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
  formatDate,
  downloadBlob
} from '../ui.js';

const { page } = await mount({ title: 'PYQ Papers', subtitle: 'Store and search previous year question papers' });

const state = { subjects: [], papers: [], filters: { q: '', year: '', subjectId: '' } };

const uploadModal = () => {
  const modal = openModal({
    title: 'Upload question paper',
    body: `
      <div class="field"><label class="label">PDF file <span class="req">*</span></label><input class="input" type="file" accept="application/pdf,.pdf" data-file /></div>
      <div class="field"><label class="label">Subject</label><select class="select" data-subject><option value="">Custom subject</option>${state.subjects.map((subject) => `<option value="${subject._id}" data-name="${escapeHtml(subject.name)}" data-sem="${escapeHtml(subject.semester || '')}">${escapeHtml(subject.name)}</option>`).join('')}</select></div>
      <div class="field"><label class="label">Subject name <span class="req">*</span></label><input class="input" data-name placeholder="e.g. Operating Systems" /></div>
      <div class="form-row">
        <div class="field"><label class="label">Year <span class="req">*</span></label><input class="input" data-year placeholder="e.g. 2024" maxlength="10" /></div>
        <div class="field"><label class="label">Semester</label><select class="select" data-semester><option value="">Optional</option>${['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'].map((s) => `<option value="${s}">${s}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label class="label">Exam name <span class="muted tiny">(optional)</span></label><input class="input" data-exam placeholder="e.g. KTU May 2024 Regular" /></div>`,
    footer: `<button class="btn" data-save>${icon('upload')} Upload PDF</button>`
  });

  modal.body.querySelector('[data-subject]').addEventListener('change', (event) => {
    const option = event.target.selectedOptions[0];
    if (option?.dataset.name) modal.body.querySelector('[data-name]').value = option.dataset.name;
    if (option?.dataset.sem) modal.body.querySelector('[data-semester]').value = option.dataset.sem;
  });

  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const file = modal.body.querySelector('[data-file]').files[0];
    const subjectName = modal.body.querySelector('[data-name]').value.trim();
    const year = modal.body.querySelector('[data-year]').value.trim();
    if (!file) return toast('Choose a PDF file to upload.', 'error');
    if (!subjectName) return toast('Enter the subject name.', 'error');
    if (year.length < 4) return toast('Enter a valid examination year.', 'error');

    const formData = new FormData();
    formData.append('file', file);
    formData.append('subjectName', subjectName);
    formData.append('year', year);
    const subjectId = modal.body.querySelector('[data-subject]').value;
    if (subjectId) formData.append('subjectId', subjectId);
    const semester = modal.body.querySelector('[data-semester]').value;
    if (semester) formData.append('semester', semester);
    const examName = modal.body.querySelector('[data-exam]').value.trim();
    if (examName) formData.append('examName', examName);

    const button = modal.footerEl.querySelector('[data-save]');
    setBusy(button, true, 'Uploading…');
    try {
      await api.upload('/api/pyq', formData);
      toast('Question paper uploaded.', 'success');
      modal.close();
      load(false);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });
};

const render = () => {
  const years = [...new Set(state.papers.map((paper) => paper.year).filter(Boolean))];
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">PYQ Papers</div>
        <div class="page-subtitle">${state.papers.length} paper${state.papers.length === 1 ? '' : 's'} archived</div>
      </div>
      <div class="page-actions"><button class="btn" data-upload>${icon('upload')} Upload paper</button></div>
    </div>

    <div class="toolbar page-section">
      <div class="search-box">${icon('search', 16)}<input class="input" data-search placeholder="Search by subject, exam or year…" value="${escapeHtml(state.filters.q)}" /></div>
      <select class="select" data-subject-filter><option value="">All subjects</option>${state.subjects.map((subject) => `<option value="${subject._id}" ${state.filters.subjectId === subject._id ? 'selected' : ''}>${escapeHtml(subject.name)}</option>`).join('')}</select>
      <select class="select" data-year-filter><option value="">All years</option>${years.map((y) => `<option value="${escapeHtml(y)}" ${state.filters.year === y ? 'selected' : ''}>${escapeHtml(y)}</option>`).join('')}</select>
    </div>

    <div class="stack">
      ${
        state.papers
          .map(
            (paper) => `<div class="list-row card">
              <div class="row-icon">${icon('pyq')}</div>
              <div class="row-main">
                <div class="row-title">${escapeHtml(paper.subjectName)} · ${escapeHtml(paper.year)}</div>
                <div class="row-sub">${[paper.examName, paper.semester, paper.file?.fileName, formatDate(paper.createdAt)].filter(Boolean).map(escapeHtml).join(' · ')}</div>
              </div>
              <div class="row-actions">
                <button class="btn ghost small" data-download="${paper._id}" data-filename="${escapeHtml(paper.file?.fileName || 'question-paper.pdf')}">${icon('download', 14)} Download</button>
                <button class="icon-btn" data-del="${paper._id}" title="Delete">${icon('trash', 14)}</button>
              </div>
            </div>`
          )
          .join('') ||
        emptyState({
          iconName: 'pyq',
          title: 'No previous year papers yet',
          text: 'Upload past exam PDFs so you can revise question patterns anytime.',
          action: '<button class="btn" data-upload>Upload your first paper</button>'
        })
      }
    </div>`;

  page.querySelectorAll('[data-upload]').forEach((button) => button.addEventListener('click', uploadModal));
  let searchTimer;
  page.querySelector('[data-search]').addEventListener('input', (event) => {
    state.filters.q = event.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => load(false), 260);
  });
  page.querySelector('[data-subject-filter]').addEventListener('change', (event) => {
    state.filters.subjectId = event.target.value;
    load(false);
  });
  page.querySelector('[data-year-filter]').addEventListener('change', (event) => {
    state.filters.year = event.target.value;
    load(false);
  });
  page.querySelectorAll('[data-download]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        const res = await api.raw(`/api/pyq/${button.dataset.download}/download`);
        const blob = await res.blob();
        downloadBlob(blob, button.dataset.filename || 'question-paper.pdf');
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  page.querySelectorAll('[data-del]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Delete paper?',
        message: 'This question paper PDF will be permanently removed.',
        confirmText: 'Delete'
      });
      if (!ok) return;
      try {
        await api.del(`/api/pyq/${button.dataset.del}`);
        toast('Paper deleted.', 'success');
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const load = async (showLoader = true) => {
  if (showLoader) page.innerHTML = loadingBlock('Loading previous year papers…');
  try {
    const params = new URLSearchParams();
    if (state.filters.q.trim()) params.set('q', state.filters.q.trim());
    if (state.filters.year) params.set('year', state.filters.year);
    if (state.filters.subjectId) params.set('subjectId', state.filters.subjectId);
    const [papersData, subjectsData] = await Promise.all([
      api.get(`/api/pyq?${params.toString()}`),
      state.subjects.length ? Promise.resolve({ subjects: state.subjects }) : api.get('/api/subjects')
    ]);
    state.papers = papersData.papers || [];
    state.subjects = subjectsData.subjects || [];
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
