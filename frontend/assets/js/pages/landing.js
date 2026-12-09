import { applyTheme, savedTheme, resolveTheme, brandMark } from '../layout.js';
import { getCachedUser } from '../api.js';
import { qs } from '../ui.js';

applyTheme(savedTheme());
qs('[data-year]').textContent = new Date().getFullYear();

// Personalise the hero for a signed-in visitor without affecting anonymous guests.
const cachedUser = getCachedUser();
const firstName = cachedUser?.name ? String(cachedUser.name).trim().split(/\s+/)[0] : '';
const heroEyebrow = qs('.hero-eyebrow');
if (firstName && heroEyebrow) {
  heroEyebrow.textContent = `✨ Welcome back, ${firstName}`;
  const primary = qs('.hero-cta .btn:not(.ghost)');
  if (primary) {
    primary.textContent = 'Continue to dashboard';
    primary.setAttribute('href', '/app/dashboard.html');
  }
  const secondary = qs('.hero-cta .btn.ghost');
  if (secondary) secondary.remove();
}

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
