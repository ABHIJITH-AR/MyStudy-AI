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
  formatDate
} from '../ui.js';

const { page } = await mount({ title: 'Revision', subtitle: 'Build exam revision schedules and track daily targets' });

const state = { subjects: [], plans: [], todayItems: [], selected: null };

const generateModal = () => {
  if (!state.subjects.length) {
    toast('Add at least one subject first before generating a revision plan.', 'info');
    return;
  }
  const tomorrow = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const modal = openModal({
    title: 'Generate revision plan',
    body: `
      <div class="field"><label class="label">Plan title <span class="muted tiny">(optional)</span></label><input class="input" data-title placeholder="e.g. Semester 5 Finals" /></div>
      <div class="form-row">
        <div class="field"><label class="label">Exam date <span class="req">*</span></label><input class="input" type="date" data-exam-date value="${tomorrow}" /></div>
        <div class="field"><label class="label">Daily study minutes</label><input class="input" type="number" min="15" max="480" value="60" data-minutes /></div>
      </div>
      <div class="field">
        <label class="label">Select subjects <span class="req">*</span></label>
        <div class="stack-sm" style="max-height:200px;overflow:auto;padding:4px 0">
          ${state.subjects
            .map(
              (subject) => `<label class="check"><input type="checkbox" data-subj value="${subject._id}" checked /> ${escapeHtml(subject.name)}${subject.semester ? ` <span class="muted tiny">(${escapeHtml(subject.semester)})</span>` : ''}</label>`
            )
            .join('')}
        </div>
      </div>`,
    footer: `<button class="btn" data-save>${icon('sparkles')} Build schedule</button>`
  });

  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const examDate = modal.body.querySelector('[data-exam-date]').value;
    const subjectIds = [...modal.body.querySelectorAll('[data-subj]:checked')].map((el) => el.value);
    if (!examDate) return toast('Choose an exam date.', 'error');
    if (!subjectIds.length) return toast('Select at least one subject.', 'error');

    const button = modal.footerEl.querySelector('[data-save]');
    setBusy(button, true, 'Generating…');
    try {
      const { plan } = await api.post('/api/revision/generate', {
        title: modal.body.querySelector('[data-title]').value.trim(),
        examDate,
        dailyMinutes: Number(modal.body.querySelector('[data-minutes]').value) || 60,
        subjectIds
      });
      toast('Revision plan created.', 'success');
      modal.close();
      state.selected = plan;
      await load(false);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });
};

const renderPlanDetail = () => {
  const plan = state.selected;
  const items = plan.items || [];
  const doneCount = items.filter((item) => item.status === 'completed').length;
  const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;

  page.innerHTML = `
    <div class="page-head">
      <div>
        <button class="btn ghost small mb-2" data-back>${icon('arrowLeft')} All revision plans</button>
        <div class="page-title">${escapeHtml(plan.title)}</div>
        <div class="page-subtitle">Exam ${formatDate(plan.examDate)} · ${plan.dailyMinutes} min/day · ${doneCount}/${items.length} targets completed</div>
      </div>
      <div class="page-actions">
        <button class="btn danger" data-del-plan>${icon('trash')} Delete plan</button>
      </div>
    </div>

    <div class="card page-section">
      <div class="row-between mb-2"><span class="small" style="font-weight:600">Progress</span><span class="badge cyan">${pct}%</span></div>
      <div class="progress"><span style="width:${pct}%"></span></div>
    </div>

    <div class="stack">
      ${
        items
          .map(
            (item) => `<label class="list-row card" style="cursor:pointer">
              <input type="checkbox" data-item="${item._id}" ${item.status === 'completed' ? 'checked' : ''} style="accent-color:var(--purple)" />
              <div class="row-main">
                <div class="row-title" style="${item.status === 'completed' ? 'text-decoration:line-through;opacity:.6' : ''}">${escapeHtml(item.subjectName)}${item.moduleName ? ` — ${escapeHtml(item.moduleName)}` : ''}</div>
                <div class="row-sub">${formatDate(item.date)} · ${item.targetMinutes || plan.dailyMinutes} min${(item.topics || []).length ? ` · ${escapeHtml(item.topics.join(', '))}` : ''}</div>
              </div>
              <span class="badge ${item.status === 'completed' ? 'green' : 'muted'}">${item.status}</span>
            </label>`
          )
          .join('') || '<p class="muted small">No revision targets in this plan.</p>'
      }
    </div>`;

  page.querySelector('[data-back]').addEventListener('click', () => {
    state.selected = null;
    render();
  });
  page.querySelector('[data-del-plan]').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Delete revision plan?',
      message: 'All scheduled targets in this plan will be removed.',
      confirmText: 'Delete'
    });
    if (!ok) return;
    try {
      await api.del(`/api/revision/plans/${plan._id}`);
      toast('Revision plan deleted.', 'success');
      state.selected = null;
      load(false);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  page.querySelectorAll('[data-item]').forEach((checkbox) => {
    checkbox.addEventListener('change', async () => {
      const status = checkbox.checked ? 'completed' : 'pending';
      try {
        const { plan: updated } = await api.patch(`/api/revision/plans/${plan._id}/items/${checkbox.dataset.item}`, { status });
        state.selected = updated;
        renderPlanDetail();
      } catch (error) {
        checkbox.checked = !checkbox.checked;
        toast(error.message, 'error');
      }
    });
  });
};

const render = () => {
  if (state.selected) return renderPlanDetail();
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Revision</div>
        <div class="page-subtitle">Daily targets and exam countdown plans</div>
      </div>
      <div class="page-actions"><button class="btn" data-new>${icon('plus')} New revision plan</button></div>
    </div>

    ${
      state.todayItems.length
        ? `<div class="card page-section">
            <div class="card-head"><div><div class="card-title">Today's targets</div><div class="card-sub">Scheduled for today</div></div><span class="badge pink">${state.todayItems.length}</span></div>
            <div class="stack-sm">
              ${state.todayItems
                .map(
                  (item) => `<div class="list-row">
                    <div class="row-icon">${icon('revision')}</div>
                    <div class="row-main">
                      <div class="row-title">${escapeHtml(item.subjectName)}${item.moduleName ? ` — ${escapeHtml(item.moduleName)}` : ''}</div>
                      <div class="row-sub">${escapeHtml(item.planTitle)} · ${item.targetMinutes} min</div>
                    </div>
                    <button class="btn ghost small" data-open="${item.planId}">Open plan</button>
                  </div>`
                )
                .join('')}
            </div>
          </div>`
        : ''
    }

    <div class="grid grid-2">
      ${
        state.plans
          .map((plan) => {
            const items = plan.items || [];
            const done = items.filter((item) => item.status === 'completed').length;
            const pct = items.length ? Math.round((done / items.length) * 100) : 0;
            return `<div class="card card-hover" data-open="${plan._id}" style="cursor:pointer">
              <div class="card-head">
                <div>
                  <div class="card-title">${escapeHtml(plan.title)}</div>
                  <div class="card-sub">Exam: ${formatDate(plan.examDate)} · ${plan.dailyMinutes} min/day</div>
                </div>
                <span class="badge cyan">${pct}%</span>
              </div>
              <div class="progress thin mb-2"><span style="width:${pct}%"></span></div>
              <div class="tiny muted">${done} of ${items.length} targets completed</div>
            </div>`;
          })
          .join('') ||
        `<div style="grid-column:1/-1">${emptyState({
          iconName: 'revision',
          title: 'No revision plans yet',
          text: 'Pick your subjects and exam date to automatically distribute modules across your days.',
          action: '<button class="btn" data-new>Create a revision plan</button>'
        })}</div>`
      }
    </div>`;

  page.querySelectorAll('[data-new]').forEach((button) => button.addEventListener('click', generateModal));
  page.querySelectorAll('[data-open]').forEach((node) => {
    node.addEventListener('click', async () => {
      try {
        const { plan } = await api.get(`/api/revision/plans/${node.dataset.open}`);
        state.selected = plan;
        render();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const load = async (showLoader = true) => {
  if (showLoader) page.innerHTML = loadingBlock('Loading revision plans…');
  try {
    const [plansData, todayData, subjectsData] = await Promise.all([
      api.get('/api/revision/plans'),
      api.get('/api/revision/today'),
      state.subjects.length ? Promise.resolve({ subjects: state.subjects }) : api.get('/api/subjects')
    ]);
    state.plans = plansData.plans || [];
    state.todayItems = todayData.items || [];
    state.subjects = subjectsData.subjects || [];
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
