import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, formatDate, timeAgo, toast, openModal, setBusy, emptyState } from '../ui.js';

const { user, page } = await mount({ title: 'Dashboard', subtitle: 'Your study overview' });

const greeting = (() => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
})();

const todayLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

const drawBars = (canvas, data) => {
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);
  const max = Math.max(...data.map((item) => item.value), 30);
  const padding = { top: 14, bottom: 26, left: 8, right: 8 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;
  const slot = chartW / data.length;
  const barW = Math.min(slot * 0.48, 38);

  const gradient = ctx.createLinearGradient(0, padding.top, 0, height - padding.bottom);
  gradient.addColorStop(0, '#ff35c8');
  gradient.addColorStop(0.55, '#b026ff');
  gradient.addColorStop(1, 'rgba(32,217,255,0.4)');

  data.forEach((item, index) => {
    const x = padding.left + slot * index + (slot - barW) / 2;
    const barH = Math.max((item.value / max) * chartH, item.value > 0 ? 5 : 2);
    const y = padding.top + chartH - barH;
    ctx.fillStyle = item.value > 0 ? gradient : 'rgba(255,255,255,0.08)';
    const radius = Math.min(8, barW / 2);
    ctx.beginPath();
    ctx.roundRect(x, y, barW, barH, [radius, radius, 4, 4]);
    ctx.fill();
    ctx.fillStyle = 'rgba(184,181,204,0.9)';
    ctx.font = '600 10.5px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(item.label, x + barW / 2, height - 8);
    if (item.value > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '600 10px "Space Grotesk", system-ui, sans-serif';
      ctx.fillText(String(item.value), x + barW / 2, y - 5);
    }
  });
};

const openSessionModal = () => {
  const modal = openModal({
    title: 'Log a study session',
    size: 'narrow',
    body: `
      <div class="field">
        <label class="label">Minutes studied</label>
        <input class="input" type="number" min="1" max="600" value="30" data-minutes />
      </div>
      <div class="field">
        <label class="label">Note <span class="muted tiny">(optional)</span></label>
        <input class="input" placeholder="What did you study?" data-note />
      </div>`,
    footer: `<button class="btn" data-save>${icon('check')} Save session</button>`
  });
  const save = modal.footerEl.querySelector('[data-save]');
  save.addEventListener('click', async () => {
    const minutes = Number(modal.body.querySelector('[data-minutes]').value);
    const note = modal.body.querySelector('[data-note]').value.trim();
    if (!minutes || minutes < 1) {
      toast('Enter a valid number of minutes.', 'error');
      return;
    }
    setBusy(save, true, 'Saving…');
    try {
      await api.post('/api/planner/sessions', { minutes, note });
      toast(`Logged ${minutes} minutes. Keep it up!`, 'success');
      modal.close();
      loadDashboard();
    } catch (error) {
      setBusy(save, false);
      toast(error.message, 'error');
    }
  });
};

const statCard = (iconName, value, label, trend = '') => `
  <div class="card stat-card">
    <div class="stat-icon">${icon(iconName)}</div>
    <div class="stat-value">${value}</div>
    <div class="stat-label">${escapeHtml(label)}</div>
    ${trend ? `<div class="stat-trend">${trend}</div>` : ''}
  </div>`;

let dashboardData = null;

const render = async () => {
  try {
    const [data, planner, flashcards] = await Promise.all([
      api.get('/api/dashboard'),
      api.get('/api/planner').catch(() => null),
      api.get('/api/flashcards?due=true').catch(() => null)
    ]);
    dashboardData = data;
    const pendingTasks = planner?.stats?.pending ?? data.stats.pendingTasks;
    const todayTasks = planner?.groups?.today || [];
    const overdue = planner?.groups?.overdue || [];
    const dueCards = flashcards?.dueCount || 0;

    page.innerHTML = `
      <div class="page-head">
        <div>
          <div class="page-title">${greeting}, ${escapeHtml(user.name.split(' ')[0])} 👋</div>
          <div class="page-subtitle">${todayLabel} · Let's make today count.</div>
        </div>
        <div class="page-actions">
          <button class="btn ghost" data-log-session>${icon('clock')} Log study</button>
          <a class="btn" href="/app/chat.html">${icon('sparkles')} Ask AI</a>
        </div>
      </div>

      <div class="grid grid-4 page-section">
        ${statCard('flame', data.stats.streak, 'Day study streak', data.stats.streak > 0 ? 'Keep the streak alive!' : 'Log a session to start')}
        ${statCard('clock', `${data.today.studyMinutes}<span style="font-size:14px;color:var(--muted)"> min</span>`, 'Studied today', `${data.weeklyStudy.reduce((sum, day) => sum + day.minutes, 0)} min this week`)}
        ${statCard('notes', data.stats.notes, 'Notes created', `${data.today.notesCreated} added today`)}
        ${statCard('quiz', dueCards, 'Flashcards due', pendingTasks ? `${pendingTasks} pending task${pendingTasks === 1 ? '' : 's'}` : 'All tasks done!')}
      </div>

      <div class="grid page-section" style="grid-template-columns: 1.6fr 1fr">
        <div class="card">
          <div class="card-head">
            <div>
              <div class="card-title">Weekly study activity</div>
              <div class="card-sub">Minutes studied over the last 7 days</div>
            </div>
            <span class="badge cyan">${data.weeklyStudy.reduce((sum, day) => sum + day.minutes, 0)} min</span>
          </div>
          <canvas data-week-chart style="width:100%;height:210px"></canvas>
        </div>

        <div class="card">
          <div class="card-title mb-2">Quick actions</div>
          <div class="stack-sm">
            <a class="list-row" href="/app/notes.html"><div class="row-icon">${icon('notes')}</div><div class="row-main"><div class="row-title">Write a note</div><div class="row-sub">Capture today's class</div></div>${icon('arrowRight', 16)}</a>
            <a class="list-row" href="/app/quizzes.html"><div class="row-icon">${icon('quiz')}</div><div class="row-main"><div class="row-title">Generate a quiz</div><div class="row-sub">Test your recall</div></div>${icon('arrowRight', 16)}</a>
            <a class="list-row" href="/app/flashcards.html"><div class="row-icon">${icon('flashcards')}</div><div class="row-main"><div class="row-title">Review flashcards</div><div class="row-sub">${dueCards} card${dueCards === 1 ? '' : 's'} due today</div></div>${icon('arrowRight', 16)}</a>
            <a class="list-row" href="/app/planner.html"><div class="row-icon">${icon('planner')}</div><div class="row-main"><div class="row-title">Open planner</div><div class="row-sub">Plan your week</div></div>${icon('arrowRight', 16)}</a>
          </div>
        </div>
      </div>

      <div class="grid page-section" style="grid-template-columns: 1.3fr 1fr">
        <div class="card">
          <div class="card-head">
            <div>
              <div class="card-title">Today's plan</div>
              <div class="card-sub">Tasks and revision targets for today</div>
            </div>
            <a class="btn ghost small" href="/app/planner.html">Open planner</a>
          </div>
          <div class="stack-sm">
            ${
              [...todayTasks, ...overdue]
                .slice(0, 5)
                .map(
                  (task) => `<div class="list-row">
                    <button class="icon-btn" data-task-toggle="${task._id}" title="Mark done">${icon('check', 15)}</button>
                    <div class="row-main">
                      <div class="row-title ${task.overdue ? '' : ''}">${escapeHtml(task.title)}</div>
                      <div class="row-sub">${task.overdue ? '<span style="color:var(--red)">Overdue</span>' : task.dueDate ? formatDate(task.dueDate) : 'No due date'}${task.startTime ? ` · ${task.startTime}` : ''}</div>
                    </div>
                    <span class="badge ${task.priority === 'high' ? 'red' : task.priority === 'low' ? 'muted' : 'yellow'}">${task.priority}</span>
                  </div>`
                )
                .join('') || emptyState({ iconName: 'check', title: 'No tasks for today', text: 'Plan a study session or add a task to stay on track.', action: '<a class="btn ghost small" href="/app/planner.html">Add a task</a>' })
            }
            ${
              (data.upcomingRevision || [])
                .slice(0, 3)
                .map(
                  (item) => `<div class="list-row">
                    <div class="row-icon">${icon('revision')}</div>
                    <div class="row-main">
                      <div class="row-title">${escapeHtml(item.subjectName || item.planTitle)}</div>
                      <div class="row-sub">${escapeHtml(item.moduleName || 'Revision')} · ${formatDate(item.date)}</div>
                    </div>
                    <span class="badge pink">Revision</span>
                  </div>`
                )
                .join('') || ''
            }
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div>
              <div class="card-title">Subject progress</div>
              <div class="card-sub">Completion across your subjects</div>
            </div>
            <a class="icon-btn" href="/app/subjects.html" title="All subjects">${icon('arrowRight')}</a>
          </div>
          <div class="stack-sm">
            ${
              data.subjectProgress.length
                ? data.subjectProgress
                    .map(
                      (subject) => `<div>
                        <div class="row-between mb-1">
                          <span class="small" style="font-weight:600">${escapeHtml(subject.name)}</span>
                          <span class="small muted">${subject.progress}%</span>
                        </div>
                        <div class="progress thin"><span style="width:${subject.progress}%; background:linear-gradient(90deg, ${escapeHtml(subject.color || '#b026ff')}, #20d9ff)"></span></div>
                      </div>`
                    )
                    .join('')
                : `<div class="empty" style="padding:24px"><p class="small">No subjects yet.</p><a class="btn ghost small mt-2" href="/app/subjects.html">Add your first subject</a></div>`
            }
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <div class="card-title">Recent activity</div>
            <div class="card-sub">What you've been up to</div>
          </div>
        </div>
        <div class="stack-sm">
          ${
            data.recentActivity.length
              ? data.recentActivity
                  .map(
                    (activity) => `<div class="list-row">
                      <div class="row-icon">${icon(activity.type === 'note' ? 'notes' : activity.type === 'quiz' ? 'quiz' : activity.type === 'timer' ? 'clock' : 'sparkles')}</div>
                      <div class="row-main">
                        <div class="row-title">${escapeHtml(activity.message)}</div>
                        <div class="row-sub">${timeAgo(activity.createdAt)}</div>
                      </div>
                    </div>`
                  )
                  .join('')
              : emptyState({ iconName: 'sparkles', title: 'Your activity will appear here', text: 'Start by adding a subject and writing your first note.' })
          }
        </div>
      </div>
      <p class="muted tiny center" style="margin-top:30px">MyStudy AI · ${new Date().getFullYear()}</p>
    `;

    const canvas = page.querySelector('[data-week-chart]');
    drawBars(
      canvas,
      data.weeklyStudy.map((day) => ({ label: day.label, value: day.minutes }))
    );
    window.addEventListener('resize', () => {
      const fresh = page.querySelector('[data-week-chart]');
      if (fresh) drawBars(fresh, data.weeklyStudy.map((day) => ({ label: day.label, value: day.minutes })));
    });

    page.querySelector('[data-log-session]').addEventListener('click', openSessionModal);
    page.querySelectorAll('[data-task-toggle]').forEach((button) => {
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          await api.patch(`/api/planner/tasks/${button.dataset.taskToggle}`, { completed: true });
          toast('Task completed. Nice work!', 'success');
          loadDashboard();
        } catch (error) {
          toast(error.message, 'error');
          button.disabled = false;
        }
      });
    });
  } catch (error) {
    page.innerHTML = `<div class="card"><div class="empty"><div class="empty-icon">${icon('alert')}</div><h3>Could not load your dashboard</h3><p>${escapeHtml(error.message)}</p><button class="btn mt-2" data-retry>Try again</button></div></div>`;
    page.querySelector('[data-retry]').addEventListener('click', () => location.reload());
  }
};

const loadDashboard = () => {
  render();
};

render();
void dashboardData;
