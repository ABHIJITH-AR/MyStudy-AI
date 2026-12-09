import { api, ensureSession, clearSession, logout, getCachedUser, setUser } from './api.js';
import { icon, escapeHtml, initials, timeAgo, qs, qsa, toast, openModal, confirmDialog } from './ui.js';

const NAV = [
  {
    group: 'Study',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: 'dashboard', href: '/app/dashboard.html' },
      { key: 'subjects', label: 'Subjects', icon: 'subjects', href: '/app/subjects.html' },
      { key: 'notes', label: 'Notes', icon: 'notes', href: '/app/notes.html' },
      { key: 'sticky-notes', label: 'Sticky Notes', icon: 'sticky', href: '/app/sticky-notes.html' },
      { key: 'materials', label: 'Materials', icon: 'materials', href: '/app/materials.html' },
      { key: 'syllabus', label: 'Syllabus', icon: 'syllabus', href: '/app/syllabus.html' }
    ]
  },
  {
    group: 'AI Tools',
    items: [
      { key: 'chat', label: 'AI Chat', icon: 'chat', href: '/app/chat.html' },
      { key: 'evaluator', label: 'Answer Evaluator', icon: 'evaluator', href: '/app/evaluator.html' },
      { key: 'question-paper', label: 'Question Paper', icon: 'paper', href: '/app/question-paper.html' },
      { key: 'math-solver', label: 'Math Solver', icon: 'math', href: '/app/math-solver.html' },
      { key: 'diagrams', label: 'Diagrams', icon: 'diagram', href: '/app/diagrams.html' }
    ]
  },
  {
    group: 'Practice',
    items: [
      { key: 'quizzes', label: 'Quizzes', icon: 'quiz', href: '/app/quizzes.html' },
      { key: 'flashcards', label: 'Flashcards', icon: 'flashcards', href: '/app/flashcards.html' },
      { key: 'question-bank', label: 'Question Bank', icon: 'bank', href: '/app/question-bank.html' },
      { key: 'pyq', label: 'PYQ Papers', icon: 'pyq', href: '/app/pyq.html' },
      { key: 'viva', label: 'Viva Practice', icon: 'viva', href: '/app/viva.html' }
    ]
  },
  {
    group: 'Plan & Track',
    items: [
      { key: 'planner', label: 'Planner', icon: 'planner', href: '/app/planner.html' },
      { key: 'revision', label: 'Revision', icon: 'revision', href: '/app/revision.html' },
      { key: 'analytics', label: 'Analytics', icon: 'analytics', href: '/app/analytics.html' }
    ]
  },
  {
    group: 'More',
    items: [
      { key: 'search', label: 'Search', icon: 'search', href: '/app/search.html' },
      { key: 'backup', label: 'Backup', icon: 'backup', href: '/app/backup.html' },
      { key: 'profile', label: 'Profile', icon: 'profile', href: '/app/profile.html' },
      { key: 'settings', label: 'Settings', icon: 'settings', href: '/app/settings.html' }
    ]
  }
];

const LOCK_AT_KEY = 'msai_unlocked_at';
const LAST_ACTIVE_KEY = 'msai_last_active';
const THEME_KEY = 'msai_theme';

export const brandMark = (size = 42) => `
  <div class="brand-mark has-img" style="width:${size}px;height:${size}px">
    <img src="/assets/icons/logo.jpeg" alt="MyStudy AI logo" />
  </div>`;

export const resolveTheme = (theme) => {
  if (theme === 'system' || !theme) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return theme;
};

export const applyTheme = (theme) => {
  const resolved = resolveTheme(theme);
  document.documentElement.dataset.theme = resolved;
  localStorage.setItem(THEME_KEY, theme);
};

export const savedTheme = () => localStorage.getItem(THEME_KEY) || getCachedUser()?.theme || 'dark';

let currentUser = null;

export const getUser = () => currentUser;

const setThemePreference = async (theme) => {
  applyTheme(theme);
  try {
    await api.patch('/api/settings', { theme });
    if (currentUser) {
      currentUser = { ...currentUser, theme };
      setUser(currentUser);
    }
  } catch {
    // theme still applies locally
  }
};

const pinScreen = (_user) =>
  new Promise((resolve) => {
    const screen = document.createElement('div');
    screen.className = 'lock-screen';
    screen.innerHTML = `
      <div class="lock-card">
        ${brandMark(48)}
        <h2 style="font-size:21px">App locked</h2>
        <p class="muted small mt-1">Enter your PIN to unlock MyStudy AI.</p>
        <div class="pin-dots">${[0, 1, 2, 3, 4, 5].map((i) => `<span class="pin-dot" data-i="${i}"></span>`).join('')}</div>
        <div class="form-error" data-error></div>
        <div class="pin-pad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-key="${n}">${n}</button>`).join('')}
          <button data-clear class="muted">C</button>
          <button data-key="0">0</button>
          <button data-back class="muted">⌫</button>
        </div>
        <button class="btn subtle small mt-3" data-signout>Sign out instead</button>
      </div>`;
    document.body.appendChild(screen);

    let pin = '';
    const dots = [...screen.querySelectorAll('.pin-dot')];
    const errorBox = screen.querySelector('[data-error]');
    let busy = false;

    const paint = () => dots.forEach((dot, index) => dot.classList.toggle('filled', index < pin.length));
    const showError = (message) => {
      errorBox.textContent = message;
      errorBox.classList.add('show');
      pin = '';
      paint();
    };

    const submit = async () => {
      if (busy || pin.length < 4) return;
      busy = true;
      try {
        await api.post('/api/settings/app-lock/verify', { pin });
        localStorage.setItem(LOCK_AT_KEY, String(Date.now()));
        screen.remove();
        resolve(true);
      } catch (error) {
        showError(error.message || 'Incorrect PIN.');
      } finally {
        busy = false;
      }
    };

    screen.addEventListener('click', async (event) => {
      const key = event.target.closest('[data-key]');
      if (key) {
        if (pin.length < 6) pin += key.dataset.key;
        errorBox.classList.remove('show');
        paint();
        if (pin.length === 6) await submit();
        return;
      }
      if (event.target.closest('[data-clear]')) {
        pin = '';
        paint();
      }
      if (event.target.closest('[data-back]')) {
        pin = pin.slice(0, -1);
        paint();
      }
      if (event.target.closest('[data-signout]')) {
        await logout();
        location.href = '/login.html';
      }
    });

    const onKey = (event) => {
      if (/^[0-9]$/.test(event.key) && pin.length < 6) {
        pin += event.key;
        paint();
        if (pin.length === 6) submit();
      }
      if (event.key === 'Backspace') {
        pin = pin.slice(0, -1);
        paint();
      }
      if (event.key === 'Enter') submit();
    };
    window.addEventListener('keydown', onKey);
    screen._cleanup = () => window.removeEventListener('keydown', onKey);
  });

const registerServiceWorker = () => {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('/service-worker.js').catch(() => {});
  }
};

const trackActivity = () => {
  let last = 0;
  const update = () => {
    const now = Date.now();
    if (now - last > 30000) {
      localStorage.setItem(LAST_ACTIVE_KEY, String(now));
      last = now;
    }
  };
  ['click', 'keydown', 'touchstart', 'scroll'].forEach((event) => window.addEventListener(event, update, { passive: true }));
  update();
};

const shouldLock = (user) => {
  if (!user?.appLock?.enabled) return false;
  const minutes = Number(user.appLock.lockAfterMinutes || 5);
  if (minutes <= 0) return true;
  const lastActive = Number(localStorage.getItem(LAST_ACTIVE_KEY) || localStorage.getItem(LOCK_AT_KEY) || 0);
  return Date.now() - lastActive > minutes * 60000;
};

const notificationModal = async () => {
  const modal = openModal({
    title: 'Notifications',
    size: '',
    body: '<div class="loading-block"><span class="spinner"></span>Loading…</div>',
    footer: '<button class="btn ghost" data-read-all>Mark all as read</button>'
  });
  try {
    const data = await api.get('/api/notifications');
    const items = data.notifications || [];
    modal.body.innerHTML = items.length
      ? `<div class="stack-sm">${items
          .map(
            (item) => `<div class="list-row" style="${item.read ? 'opacity:.6' : ''}">
              <div class="row-icon">${icon('bell')}</div>
              <div class="row-main">
                <div class="row-title">${escapeHtml(item.title)}</div>
                <div class="row-sub">${escapeHtml(item.message)}</div>
                <div class="row-sub tiny">${timeAgo(item.createdAt)}</div>
              </div>
              <div class="row-actions"><button class="icon-btn" data-read="${item._id}" title="Mark read">${icon('check', 14)}</button></div>
            </div>`
          )
          .join('')}</div>`
      : `<div class="empty"><div class="empty-icon">${icon('bell')}</div><h3>All caught up</h3><p>You have no notifications right now.</p></div>`;
    modal.body.querySelectorAll('[data-read]').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          await api.patch(`/api/notifications/${button.dataset.read}/read`);
          button.closest('.list-row').style.opacity = '0.55';
          refreshNotifications();
        } catch (error) {
          toast(error.message, 'error');
        }
      });
    });
    modal.footerEl.querySelector('[data-read-all]').addEventListener('click', async () => {
      try {
        await api.post('/api/notifications/read-all');
        toast('All notifications marked as read.', 'success');
        modal.close();
        refreshNotifications();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  } catch (error) {
    modal.body.innerHTML = `<p class="muted">${escapeHtml(error.message)}</p>`;
  }
};

let refreshNotifications = () => {};

const userMenuModal = () => {
  const modal = openModal({
    title: 'Account',
    size: 'narrow',
    body: `
      <div class="flex" style="gap:13px">
        <div class="avatar" style="width:46px;height:46px">${escapeHtml(initials(currentUser?.name))}</div>
        <div style="min-width:0">
          <div style="font-weight:650">${escapeHtml(currentUser?.name || 'Student')}</div>
          <div class="muted small truncate">${escapeHtml(currentUser?.email || '')}</div>
        </div>
      </div>
      <div class="stack-sm mt-3">
        <a class="list-row" href="/app/profile.html"><div class="row-icon">${icon('profile')}</div><div class="row-main"><div class="row-title">Profile</div><div class="row-sub">Manage your personal details</div></div></a>
        <a class="list-row" href="/app/settings.html"><div class="row-icon">${icon('settings')}</div><div class="row-main"><div class="row-title">Settings</div><div class="row-sub">Theme, AI, notifications & app lock</div></div></a>
        <a class="list-row" href="/app/backup.html"><div class="row-icon">${icon('backup')}</div><div class="row-main"><div class="row-title">Backup</div><div class="row-sub">Export or restore your data</div></div></a>
      </div>`,
    footer: `<button class="btn ghost" data-logout>${icon('logout')} Sign out</button>`
  });
  modal.footerEl.querySelector('[data-logout]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Sign out?', message: 'You will need to sign in again to access your study data.', confirmText: 'Sign out' });
    if (!ok) return;
    await logout();
    location.href = '/login.html';
  });
};

export const mount = async ({ title = 'Dashboard', subtitle = '', actions = '' } = {}) => {
  let user;
  try {
    user = await ensureSession();
  } catch {
    clearSession();
    location.href = '/login.html';
    return new Promise(() => {});
  }
  currentUser = user;
  applyTheme(savedTheme());

  const pageKey = (location.pathname.split('/').pop() || 'dashboard.html').replace('.html', '');
  const shell = document.getElementById('app');
  shell.innerHTML = `
    <div class="sidebar-backdrop" data-sidebar-backdrop></div>
    <div class="app-shell">
      <aside class="sidebar" data-sidebar>
        <div class="sidebar-brand">
          ${brandMark()}
          <div>
            <div class="brand-name">MyStudy <span>AI</span></div>
            <div class="brand-tag">Learn smarter</div>
          </div>
        </div>
        <nav class="sidebar-nav">
          ${NAV.map(
            (group) => `
            <div class="nav-group">
              <div class="nav-group-title">${group.group}</div>
              ${group.items
                .map(
                  (item) => `<a class="nav-link ${item.key === pageKey ? 'active' : ''}" href="${item.href}" data-nav="${item.key}">
                    ${icon(item.icon)}<span>${item.label}</span>
                  </a>`
                )
                .join('')}
            </div>`
          ).join('')}
        </nav>
        <div class="sidebar-foot">
          <div class="user-chip" data-user-menu>
            <div class="avatar">${escapeHtml(initials(user.name))}</div>
            <div style="min-width:0">
              <div class="user-chip-name">${escapeHtml(user.name)}</div>
              <div class="user-chip-sub">${escapeHtml(user.educationLevel || 'Student')}</div>
            </div>
            <button class="icon-btn" aria-label="Account menu">${icon('more', 15)}</button>
          </div>
        </div>
      </aside>

      <div class="main-area">
        <header class="topbar">
          <button class="icon-btn mobile-menu" data-mobile-menu aria-label="Open menu">${icon('menu')}</button>
          <div>
            <h1>${escapeHtml(title)}</h1>
            ${subtitle ? `<div class="page-crumb">${escapeHtml(subtitle)}</div>` : ''}
          </div>
          <div class="topbar-actions">
            ${actions}
            <a class="icon-btn" href="/app/search.html" title="Search" aria-label="Search">${icon('search')}</a>
            <button class="icon-btn" data-theme-toggle title="Toggle theme" aria-label="Toggle theme">${icon(resolveTheme(savedTheme()) === 'light' ? 'moon' : 'sun')}</button>
            <button class="icon-btn" data-notifications title="Notifications" aria-label="Notifications" style="position:relative">
              ${icon('bell')}
              <span data-notif-badge hidden style="position:absolute;top:5px;right:5px;min-width:15px;height:15px;border-radius:999px;background:var(--pink);color:#fff;font-size:9px;font-weight:700;display:grid;place-items:center;padding:0 3px"></span>
            </button>
            <div class="avatar" data-user-menu style="cursor:pointer" title="Account">${escapeHtml(initials(user.name))}</div>
          </div>
        </header>
        <main class="page" id="page"></main>
      </div>
    </div>`;

  const sidebar = qs('[data-sidebar]', shell);
  const backdrop = qs('[data-sidebar-backdrop]', shell);
  const toggleSidebar = (open) => {
    sidebar.classList.toggle('open', open);
    backdrop.classList.toggle('open', open);
  };
  qs('[data-mobile-menu]', shell).addEventListener('click', () => toggleSidebar(true));
  backdrop.addEventListener('click', () => toggleSidebar(false));
  qsa('.nav-link', shell).forEach((link) => link.addEventListener('click', () => toggleSidebar(false)));

  qsa('[data-user-menu]', shell).forEach((node) => node.addEventListener('click', userMenuModal));
  qs('[data-theme-toggle]', shell).addEventListener('click', (event) => {
    const next = resolveTheme(savedTheme()) === 'light' ? 'dark' : 'light';
    setThemePreference(next);
    event.currentTarget.innerHTML = icon(next === 'light' ? 'moon' : 'sun');
  });
  qs('[data-notifications]', shell).addEventListener('click', notificationModal);

  refreshNotifications = async () => {
    try {
      const data = await api.get('/api/notifications');
      const badge = qs('[data-notif-badge]', shell);
      if (data.unread > 0) {
        badge.hidden = false;
        badge.textContent = data.unread > 9 ? '9+' : String(data.unread);
      } else {
        badge.hidden = true;
      }
    } catch {
      // silent
    }
  };
  refreshNotifications();

  registerServiceWorker();
  trackActivity();

  if (shouldLock(user)) {
    await pinScreen(user);
  }

  return { user, page: qs('#page', shell), shell, setSubtitle: (text) => { const crumb = qs('.page-crumb', shell); if (crumb) crumb.textContent = text; } };
};

export const appFooterNote = `<p class="muted tiny center" style="margin-top:34px">MyStudy AI · Your AI-powered study companion</p>`;
