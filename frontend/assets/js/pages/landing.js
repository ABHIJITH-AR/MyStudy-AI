import { applyTheme, savedTheme, resolveTheme, brandMark } from '../layout.js';
import { qs } from '../ui.js';

applyTheme(savedTheme());
qs('[data-year]').textContent = new Date().getFullYear();

const setupThemeToggle = () => {
  if (qs('[data-theme-toggle]')) return;
  const button = document.createElement('button');
  button.className = 'icon-btn';
  button.dataset.themeToggle = 'true';
  button.title = 'Toggle theme';
  button.style.position = 'fixed';
  button.style.bottom = '18px';
  button.style.right = '18px';
  button.style.zIndex = '50';
  button.innerHTML = resolveTheme(savedTheme()) === 'light' ? '🌙' : '☀️';
  button.addEventListener('click', () => {
    const next = resolveTheme(savedTheme()) === 'light' ? 'dark' : 'light';
    applyTheme(next);
    button.innerHTML = next === 'light' ? '🌙' : '☀️';
  });
  document.body.appendChild(button);
};

setupThemeToggle();
void brandMark;
