import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, toast, setBusy, formatDate, qs } from '../ui.js';

const { page } = await mount({ title: 'Planner', subtitle: 'Tasks, sessions and your study timer' });

const state = { data: null, subjects: [], timer: { seconds: 25 * 60, running: false, duration: 25 * 60, interval: null } };
const priorityBadge = { high: 'red', medium: 'yellow', low: 'muted' };

const taskModal = (task = null) => {
  const isEdit = Boolean(task);
  const modal = openModal({
    title: isEdit ? 'Edit task' : 'Add a study task',
    body: `
      <div class="field"><label class="label">Task title <span class="req">*</span></label><input class="input" data-title placeholder="e.g. Revise Module 2 problems" value="${escapeHtml(task?.title || '')}" /></div>
      <div class="form-row">
        <div class="field">
          <label class="label">Subject</label>
          <select class="select" data-subject><option value="">No subject</option>${state.subjects.map((subject) => `<option value="${subject._id}" ${task?.subjectId === subject._id ? 'selected' : ''}>${escapeHtml(subject.name)}</option>`).join('')}</select>
        </div>
        <div class="field">
          <label class="label">Priority</label>
          <select class="select" data-priority><option value="low" ${task?.priority === 'low' ? 'selected' : ''}>Low</option><option value="medium" ${!task || task.priority === 'medium' ? 'selected' : ''}>Medium</option><option value="high" ${task?.priority === 'high' ? 'selected' : ''}>High</option></select>
        </div>
      </div>
      <div class="form-row">
        <div class="field"><label class="label">Due date</label><input class="input" type="date" data-due value="${task?.dueDate ? new Date(task.dueDate).toISOString().slice(0, 10) : ''}" /></div>
        <div class="field"><label class="label">Start time</label><input class="input" type="time" data-start value="${escapeHtml(task?.startTime || '')}" /></div>
      </div>
      <div class="field"><label class="label">Notes <span class="muted tiny">(optional)</span></label><textarea class="textarea" data-notes placeholder="Details or resources…">${escapeHtml(task?.notes || '')}</textarea></div>`,
    footer: `<button class="btn" data-save>${icon('check')} ${isEdit ? 'Save changes' : 'Add task'}</button>`
  });
  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const title = modal.body.querySelector('[data-title]').value.trim();
    if (!title) {
      toast('Enter a task title.', 'error');
      return;
    }
    const payload = {
      title,
      subjectId: modal.body.querySelector('[data-subject]').value || null,
      priority: modal.body.querySelector('[data-priority]').value,
      dueDate: modal.body.querySelector('[data-due]').value || null,
      startTime: modal.body.querySelector('[data-start]').value,
      notes: modal.body.querySelector('[data-notes]').value.trim()
    };
    const button = modal.footerEl.querySelector('[data-save]');
    setBusy(button, true, 'Saving…');
    try {
      if (isEdit) {
        await api.patch(`/api/planner/tasks/${task._id}`, payload);
      } else {
        await api.post('/api/planner/tasks', payload);
      }
      toast(isEdit ? 'Task updated.' : 'Task added.', 'success');
      modal.close();
      load(false);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });
};

const sessionModal = () => {
  const modal = openModal({
    title: 'Log a study session',
    size: 'narrow',
    body: `
      <div class="field"><label class="label">Minutes studied</label><input class="input" type="number" min="1" max="600" value="30" data-minutes /></div>
      <div class="field"><label class="label">Subject</label><select class="select" data-subject><option value="">No subject</option>${state.subjects.map((subject) => `<option value="${subject._id}">${escapeHtml(subject.name)}</option>`).join('')}</select></div>
      <div class="field"><label class="label">Note <span class="muted tiny">(optional)</span></label><input class="input" data-note placeholder="What did you study?" /></div>`,
    footer: `<button class="btn" data-save>${icon('check')} Save session</button>`
  });
  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const minutes = Number(modal.body.querySelector('[data-minutes]').value);
    if (!minutes || minutes < 1) return toast('Enter a valid number of minutes.', 'error');
    try {
      await api.post('/api/planner/sessions', {
        minutes,
        subjectId: modal.body.querySelector('[data-subject]').value || null,
        note: modal.body.querySelector('[data-note]').value.trim()
      });
      toast(`Logged ${minutes} minutes.`, 'success');
      modal.close();
      load(false);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
};

const startTimer = () => {
  if (state.timer.running) return;
  state.timer.running = true;
  state.timer.interval = setInterval(() => {
    state.timer.seconds -= 1;
    renderTimer();
    if (state.timer.seconds <= 0) {
      clearInterval(state.timer.interval);
      state.timer.running = false;
      state.timer.seconds = 0;
      renderTimer();
      toast('Focus session complete. Log it below!', 'success', 6000);
      api.post('/api/planner/sessions', { minutes: Math.round(state.timer.duration / 60) }).then(() => load(false)).catch(() => {});
    }
  }, 1000);
};

const pauseTimer = () => {
  state.timer.running = false;
  clearInterval(state.timer.interval);
  renderTimer();
};

const resetTimer = (minutes = 25) => {
  pauseTimer();
  state.timer.duration = minutes * 60;
  state.timer.seconds = minutes * 60;
  renderTimer();
};

const renderTimer = () => {
  const el = page.querySelector('[data-timer]');
  if (!el) return;
  const m = Math.floor(state.timer.seconds / 60);
  const s = String(state.timer.seconds % 60).padStart(2, '0');
  el.textContent = `${m}:${s}`;
};

const taskRow = (task) => `
  <div class="list-row">
    <button class="icon-btn" data-toggle="${task._id}" title="Mark complete">${icon(task.completed ? 'check' : 'clock', 15)}</button>
    <div class="row-main">
      <div class="row-title" style="${task.completed ? 'text-decoration:line-through;opacity:.6' : ''}">${escapeHtml(task.title)}</div>
      <div class="row-sub">${task.overdue ? '<span style="color:var(--red)">Overdue</span> · ' : ''}${task.dueDate ? formatDate(task.dueDate) : 'No due date'}${task.startTime ? ` · ${escapeHtml(task.startTime)}` : ''}${task.notes ? ` · ${escapeHtml(task.notes.slice(0, 60))}` : ''}</div>
    </div>
    <span class="badge ${priorityBadge[task.priority] || 'muted'}">${task.priority}</span>
    <button class="icon-btn" data-edit="${task._id}" title="Edit">${icon('edit', 14)}</button>
    <button class="icon-btn" data-del="${task._id}" title="Delete">${icon('trash', 14)}</button>
  </div>`;

const render = () => {
  const { stats, groups, week } = state.data;
  const maxMinutes = Math.max(...week.map((day) => day.minutes), 30);
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Planner</div>
        <div class="page-subtitle">Plan your week, track sessions and keep your streak alive</div>
      </div>
      <div class="page-actions">
        <button class="btn ghost" data-session>${icon('clock')} Log session</button>
        <button class="btn" data-task>${icon('plus')} Add task</button>
      </div>
    </div>

    <div class="grid grid-4 page-section">
      <div class="card stat-card"><div class="stat-icon">${icon('clock')}</div><div class="stat-value">${stats.minutesThisWeek}<span style="font-size:14px;color:var(--muted)"> min</span></div><div class="stat-label">This week</div></div>
      <div class="card stat-card"><div class="stat-icon">${icon('flame')}</div><div class="stat-value">${stats.minutesToday}<span style="font-size:14px;color:var(--muted)"> min</span></div><div class="stat-label">Today</div></div>
      <div class="card stat-card"><div class="stat-icon">${icon('planner')}</div><div class="stat-value">${stats.pending}</div><div class="stat-label">Pending tasks</div></div>
      <div class="card stat-card"><div class="stat-icon">${icon('check')}</div><div class="stat-value">${stats.completedThisWeek}</div><div class="stat-label">Completed this week</div></div>
    </div>

    <div class="grid page-section" style="grid-template-columns:1.5fr 1fr">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Weekly focus</div><div class="card-sub">Minutes per day</div></div></div>
        <div class="flex" style="align-items:flex-end;gap:10px;height:170px">
          ${week
            .map(
              (day) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;justify-content:flex-end">
                <span class="tiny muted">${day.minutes || ''}</span>
                <div style="width:100%;max-width:34px;border-radius:8px 8px 4px 4px;background:${day.minutes ? 'var(--grad)' : 'rgba(255,255,255,.07)'};height:${Math.max((day.minutes / maxMinutes) * 120, day.minutes ? 8 : 3)}px"></div>
                <span class="tiny muted">${new Date(`${day.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' })}</span>
              </div>`
            )
            .join('')}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">Focus timer</div><div class="card-sub">Pomodoro-style sessions</div></div></div>
        <div class="center">
          <div data-timer style="font-size:42px;font-weight:700;letter-spacing:-0.03em;font-variant-numeric:tabular-nums">${Math.floor(state.timer.seconds / 60)}:${String(state.timer.seconds % 60).padStart(2, '0')}</div>
          <div class="flex mt-2" style="justify-content:center">
            ${[15, 25, 45, 60].map((minutes) => `<button class="chip ${state.timer.duration === minutes * 60 ? 'active' : ''}" data-duration="${minutes}">${minutes}m</button>`).join('')}
          </div>
          <div class="flex mt-3" style="justify-content:center">
            <button class="btn" data-start>${icon('play')} Start</button>
            <button class="btn ghost" data-pause>${icon('pause')} Pause</button>
          </div>
        </div>
      </div>
    </div>

    <div class="grid page-section" style="grid-template-columns:1fr 1fr">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Today &amp; overdue</div><div class="card-sub">What needs attention now</div></div><span class="badge pink">${groups.today.length + groups.overdue.length}</span></div>
        <div class="stack-sm">
          ${[...groups.overdue, ...groups.today].map(taskRow).join('') || '<p class="muted small">Nothing due today. Add a task to plan ahead.</p>'}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><div><div class="card-title">Upcoming</div><div class="card-sub">Next tasks on your list</div></div></div>
        <div class="stack-sm">
          ${groups.upcoming.concat(groups.noDate).slice(0, 6).map(taskRow).join('') || '<p class="muted small">No upcoming tasks.</p>'}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head"><div><div class="card-title">Recently completed</div><div class="card-sub">A little victory list</div></div></div>
      <div class="stack-sm">${groups.completed.slice(0, 6).map(taskRow).join('') || '<p class="muted small">Completed tasks will appear here.</p>'}</div>
    </div>`;

  page.querySelectorAll('[data-task]').forEach((button) => button.addEventListener('click', () => taskModal()));
  page.querySelector('[data-session]').addEventListener('click', sessionModal);
  page.querySelectorAll('[data-toggle]').forEach((button) => {
    button.addEventListener('click', async () => {
      const task = state.data.tasks.find((item) => item._id === button.dataset.toggle);
      try {
        await api.patch(`/api/planner/tasks/${task._id}`, { completed: !task.completed });
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  page.querySelectorAll('[data-edit]').forEach((button) => {
    button.addEventListener('click', () => {
      const task = state.data.tasks.find((item) => item._id === button.dataset.edit);
      if (task) taskModal(task);
    });
  });
  page.querySelectorAll('[data-del]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Delete task?', message: 'This task will be removed from your planner.', confirmText: 'Delete task' });
      if (!ok) return;
      try {
        await api.del(`/api/planner/tasks/${button.dataset.del}`);
        toast('Task deleted.', 'success');
        load(false);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
  page.querySelectorAll('[data-duration]').forEach((chip) => {
    chip.addEventListener('click', () => {
      resetTimer(Number(chip.dataset.duration));
      page.querySelectorAll('[data-duration]').forEach((item) => item.classList.toggle('active', item === chip));
    });
  });
  page.querySelector('[data-start]').addEventListener('click', startTimer);
  page.querySelector('[data-pause]').addEventListener('click', pauseTimer);
};

const load = async (showLoader = true) => {
  if (showLoader) page.innerHTML = '<div class="loading-block"><span class="spinner"></span>Loading planner…</div>';
  try {
    const [planner, subjectsData] = await Promise.all([api.get('/api/planner'), api.get('/api/subjects')]);
    state.data = planner;
    state.subjects = subjectsData.subjects;
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
void qs;
