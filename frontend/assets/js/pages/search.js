import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, emptyState, loadingBlock } from '../ui.js';

const { page } = await mount({ title: 'Search', subtitle: 'Find anything across subjects, notes, chats and syllabus' });

const initialQuery = new URLSearchParams(location.search).get('q') || '';
const state = { query: initialQuery, groups: [], total: 0, loading: false, error: '' };

const groupIcon = (type) => {
  const map = {
    subjects: 'subjects',
    modules: 'subjects',
    notes: 'notes',
    questions: 'bank',
    assignments: 'paper',
    chats: 'chat',
    syllabus: 'syllabus',
    pyq: 'pyq',
    revision: 'revision'
  };
  return map[type] || 'search';
};

const renderResults = () => {
  const container = page.querySelector('[data-results]');
  if (!container) return;

  if (state.loading) {
    container.innerHTML = loadingBlock('Searching your workspace…');
    return;
  }
  if (state.error) {
    container.innerHTML = `<div class="card"><p class="muted">${escapeHtml(state.error)}</p></div>`;
    return;
  }
  if (state.query.trim().length < 2) {
    container.innerHTML = emptyState({
      iconName: 'search',
      title: 'Search MyStudy AI',
      text: 'Type at least 2 characters to search across subjects, modules, notes, question bank, chats, syllabus, PYQs and revision plans.'
    });
    return;
  }
  if (!state.groups.length) {
    container.innerHTML = emptyState({
      iconName: 'search',
      title: 'No matches found',
      text: `Nothing matched "${state.query.trim()}". Try a different keyword.`
    });
    return;
  }

  container.innerHTML = `
    <p class="muted small mb-2">Found <strong>${state.total}</strong> result${state.total === 1 ? '' : 's'} for "${escapeHtml(state.query.trim())}"</p>
    <div class="stack">
      ${state.groups
        .map(
          (group) => `<div class="card">
            <div class="card-head">
              <div><div class="card-title">${escapeHtml(group.label)}</div></div>
              <span class="badge muted">${group.items.length}</span>
            </div>
            <div class="stack-sm">
              ${group.items
                .map(
                  (item) => `<a class="list-row" href="${escapeHtml(item.link || '/app/dashboard.html')}">
                    <div class="row-icon">${icon(groupIcon(group.type))}</div>
                    <div class="row-main">
                      <div class="row-title">${escapeHtml(item.title)}</div>
                      ${item.subtitle ? `<div class="row-sub">${escapeHtml(item.subtitle)}</div>` : ''}
                    </div>
                    ${icon('arrowRight', 15)}
                  </a>`
                )
                .join('')}
            </div>
          </div>`
        )
        .join('')}
    </div>`;
};

const runSearch = async () => {
  const q = state.query.trim();
  const nextUrl = q ? `/app/search.html?q=${encodeURIComponent(q)}` : '/app/search.html';
  history.replaceState(null, '', nextUrl);

  if (q.length < 2) {
    state.groups = [];
    state.total = 0;
    state.error = '';
    renderResults();
    return;
  }

  state.loading = true;
  state.error = '';
  renderResults();
  try {
    const data = await api.get(`/api/search?q=${encodeURIComponent(q)}`);
    state.groups = data.groups || [];
    state.total = data.total || 0;
  } catch (error) {
    state.error = error.message;
  } finally {
    state.loading = false;
    renderResults();
  }
};

page.innerHTML = `
  <div class="page-head">
    <div>
      <div class="page-title">Search</div>
      <div class="page-subtitle">Instant search across your entire study library</div>
    </div>
  </div>
  <div class="card page-section">
    <div class="search-box" style="width:100%">
      ${icon('search', 18)}
      <input class="input" data-query placeholder="Search subjects, notes, questions, chats, syllabus…" value="${escapeHtml(state.query)}" autofocus />
    </div>
  </div>
  <div data-results></div>`;

let timer;
const input = page.querySelector('[data-query]');
input.addEventListener('input', () => {
  state.query = input.value;
  clearTimeout(timer);
  timer = setTimeout(runSearch, 280);
});

if (state.query.trim().length >= 2) runSearch();
else renderResults();
