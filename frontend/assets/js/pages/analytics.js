import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, formatDate, emptyState } from '../ui.js';

const { page } = await mount({ title: 'Analytics', subtitle: 'Your progress at a glance' });

const drawLine = (canvas, data) => {
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);
  const padding = { top: 18, bottom: 28, left: 12, right: 12 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;
  const max = Math.max(...data.map((item) => item.minutes), 30);
  const points = data.map((item, index) => ({
    x: padding.left + (chartW / Math.max(data.length - 1, 1)) * index,
    y: padding.top + chartH - (item.minutes / max) * chartH,
    ...item
  }));

  const gradients = ctx.createLinearGradient(0, padding.top, 0, height - padding.bottom);
  gradients.addColorStop(0, 'rgba(255,53,200,0.35)');
  gradients.addColorStop(1, 'rgba(32,217,255,0)');
  ctx.beginPath();
  ctx.moveTo(points[0].x, height - padding.bottom);
  points.forEach((point) => ctx.lineTo(point.x, point.y));
  ctx.lineTo(points[points.length - 1].x, height - padding.bottom);
  ctx.closePath();
  ctx.fillStyle = gradients;
  ctx.fill();

  const stroke = ctx.createLinearGradient(0, 0, width, 0);
  stroke.addColorStop(0, '#ff35c8');
  stroke.addColorStop(0.55, '#b026ff');
  stroke.addColorStop(1, '#20d9ff');
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  points.forEach((point) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#b026ff';
    ctx.fill();
    ctx.fillStyle = 'rgba(184,181,204,0.9)';
    ctx.font = '600 10px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(point.label, point.x, height - 8);
  });
};

const load = async () => {
  page.innerHTML = '<div class="loading-block"><span class="spinner"></span>Crunching your numbers…</div>';
  try {
    const data = await api.get('/api/analytics');
    const o = data.overview;
    page.innerHTML = `
      <div class="page-head">
        <div>
          <div class="page-title">Analytics</div>
          <div class="page-subtitle">Last 30 days of study activity</div>
        </div>
        <div class="page-actions"><a class="btn ghost" href="/app/planner.html">${icon('planner')} Open planner</a></div>
      </div>

      <div class="grid grid-4 page-section">
        <div class="card stat-card"><div class="stat-icon">${icon('clock')}</div><div class="stat-value">${Math.round(o.studyMinutes30d / 60)}<span style="font-size:14px;color:var(--muted)"> h</span></div><div class="stat-label">Studied in 30 days</div></div>
        <div class="card stat-card"><div class="stat-icon">${icon('flame')}</div><div class="stat-value">${o.streak}</div><div class="stat-label">Day streak</div></div>
        <div class="card stat-card"><div class="stat-icon">${icon('target')}</div><div class="stat-value">${o.averageScore}%</div><div class="stat-label">Quiz average</div></div>
        <div class="card stat-card"><div class="stat-icon">${icon('check')}</div><div class="stat-value">${o.openTasks}<span style="font-size:14px;color:var(--muted)"> open</span></div><div class="stat-label">${o.tasks} total tasks</div></div>
      </div>

      <div class="grid page-section" style="grid-template-columns:1.6fr 1fr">
        <div class="card">
          <div class="card-head"><div><div class="card-title">Study minutes</div><div class="card-sub">Daily focus over the last 14 days</div></div><span class="badge cyan">${o.studyMinutesToday} min today</span></div>
          <canvas data-chart style="width:100%;height:220px"></canvas>
        </div>
        <div class="card">
          <div class="card-head"><div><div class="card-title">Learning snapshot</div><div class="card-sub">Content you've built</div></div></div>
          <div class="stack-sm">
            <div class="list-row"><div class="row-icon">${icon('subjects')}</div><div class="row-main"><div class="row-title">${o.subjects} subjects</div><div class="row-sub">${o.notes} notes created</div></div></div>
            <div class="list-row"><div class="row-icon">${icon('quiz')}</div><div class="row-main"><div class="row-title">${o.quizAttempts} quiz attempts</div><div class="row-sub">Average ${o.averageScore}%</div></div></div>
            <div class="list-row"><div class="row-icon">${icon('flashcards')}</div><div class="row-main"><div class="row-title">${o.flashcards} flashcards</div><div class="row-sub">${o.flashcardsDue} due for review</div></div></div>
            <div class="list-row"><div class="row-icon">${icon('revision')}</div><div class="row-main"><div class="row-title">${o.revisionCompletion}% revision done</div><div class="row-sub">Across your revision plans</div></div></div>
          </div>
        </div>
      </div>

      <div class="grid page-section" style="grid-template-columns:1fr 1fr">
        <div class="card">
          <div class="card-head"><div><div class="card-title">Subject progress</div><div class="card-sub">Based on completed topics</div></div></div>
          <div class="stack-sm">
            ${data.subjects
              .map(
                (subject) => `<div>
                  <div class="row-between mb-1"><span class="small" style="font-weight:600">${escapeHtml(subject.name)}</span><span class="tiny muted">${subject.progress}%${subject.quizAverage !== null ? ` · quiz ${subject.quizAverage}%` : ''}</span></div>
                  <div class="progress thin"><span style="width:${subject.progress}%"></span></div>
                </div>`
              )
              .join('') || '<p class="muted small">Add subjects and mark topics complete to see progress.</p>'}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div><div class="card-title">Needs attention</div><div class="card-sub">Lowest quiz averages by subject</div></div></div>
          <div class="stack-sm">
            ${data.weakSubjects
              .map(
                (subject) => `<div class="list-row">
                  <div class="row-icon" style="color:var(--red)">${icon('target')}</div>
                  <div class="row-main"><div class="row-title">${escapeHtml(subject.name)}</div><div class="row-sub">Quiz average ${subject.quizAverage}%</div></div>
                  <a class="btn ghost small" href="/app/quizzes.html">Practice</a>
                </div>`
              )
              .join('') || '<p class="muted small">Take a few quizzes and we will highlight the subjects that need the most attention.</p>'}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><div class="card-title">Recent quizzes</div><div class="card-sub">Your latest practice runs</div></div></div>
        <div class="stack-sm">
          ${data.recentQuizzes
            .map(
              (quiz) => `<div class="list-row">
                <div class="row-icon">${icon('quiz')}</div>
                <div class="row-main"><div class="row-title">${escapeHtml(quiz.title)}</div><div class="row-sub">${escapeHtml(quiz.subjectName || 'General')} · ${quiz.questionCount} questions · ${formatDate(quiz.createdAt)}</div></div>
                <span class="badge ${quiz.lastPercentage !== null && quiz.lastPercentage >= 60 ? 'green' : 'muted'}">${quiz.lastPercentage !== null ? `${quiz.lastPercentage}%` : 'New'}</span>
              </div>`
            )
            .join('') || emptyState({ iconName: 'quiz', title: 'No quiz attempts yet', text: 'Generate a quiz and your scores will appear here.', action: '<a class="btn small" href="/app/quizzes.html">Take a quiz</a>' })}
        </div>
      </div>`;

    drawLine(page.querySelector('[data-chart]'), data.daily);
    window.addEventListener('resize', () => {
      const canvas = page.querySelector('[data-chart]');
      if (canvas) drawLine(canvas, data.daily);
    });
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
