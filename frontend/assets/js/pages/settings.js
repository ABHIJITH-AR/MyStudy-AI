import { mount, applyTheme, savedTheme } from '../layout.js';
import { api, setUser } from '../api.js';
import { icon, escapeHtml, openModal, toast, setBusy } from '../ui.js';

const { page, user } = await mount({ title: 'Settings', subtitle: 'Make MyStudy AI yours' });

let state = { settings: {}, theme: savedTheme(), appLock: { enabled: false, lockAfterMinutes: 5 } };

const pinModal = () => {
  const modal = openModal({
    title: 'Set app lock PIN',
    size: 'narrow',
    body: `
      <div class="field"><label class="label">New PIN <span class="req">*</span></label><input class="input" type="password" inputmode="numeric" maxlength="6" data-pin placeholder="4–6 digits" /></div>
      <div class="field"><label class="label">Confirm PIN <span class="req">*</span></label><input class="input" type="password" inputmode="numeric" maxlength="6" data-confirm placeholder="Re-enter PIN" /></div>
      <div class="field"><label class="label">Lock after</label><select class="select" data-minutes><option value="0">Immediately on leave</option><option value="5" selected>5 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">1 hour</option></select></div>
      <p class="hint">Your PIN protects the app on this device. Keep it somewhere safe.</p>`,
    footer: `<button class="btn" data-save>${icon('lock')} Enable app lock</button>`
  });
  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const pin = modal.body.querySelector('[data-pin]').value.trim();
    const confirm = modal.body.querySelector('[data-confirm]').value.trim();
    if (!/^\d{4,6}$/.test(pin)) return toast('PIN must be 4 to 6 digits.', 'error');
    if (pin !== confirm) return toast('PINs do not match.', 'error');
    const button = modal.footerEl.querySelector('[data-save]');
    setBusy(button, true, 'Enabling…');
    try {
      const data = await api.post('/api/settings/app-lock', { pin, lockAfterMinutes: Number(modal.body.querySelector('[data-minutes]').value) });
      state.appLock = data.appLock;
      if (user) setUser({ ...user, appLock: state.appLock });
      toast('App lock enabled.', 'success');
      modal.close();
      render();
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });
};

const removePinModal = () => {
  const modal = openModal({
    title: 'Disable app lock',
    size: 'narrow',
    body: `<div class="field"><label class="label">Current PIN</label><input class="input" type="password" inputmode="numeric" maxlength="6" data-pin placeholder="Enter your PIN" /></div>`,
    footer: `<button class="btn danger" data-remove>Disable app lock</button>`
  });
  modal.footerEl.querySelector('[data-remove]').addEventListener('click', async () => {
    const pin = modal.body.querySelector('[data-pin]').value.trim();
    if (!/^\d{4,6}$/.test(pin)) return toast('Enter your PIN.', 'error');
    const button = modal.footerEl.querySelector('[data-remove]');
    setBusy(button, true, 'Disabling…');
    try {
      await api.del('/api/settings/app-lock', { pin });
      state.appLock = { enabled: false, lockAfterMinutes: state.appLock.lockAfterMinutes };
      if (user) setUser({ ...user, appLock: state.appLock });
      toast('App lock disabled.', 'success');
      modal.close();
      render();
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });
};

const savePreferences = async (button) => {
  const language = page.querySelector('[data-language]').value;
  const aiLanguage = page.querySelector('[data-ai-language]').value;
  const aiLength = page.querySelector('[data-ai-length]').value;
  setBusy(button, true, 'Saving…');
  try {
    const data = await api.patch('/api/settings', { settings: { language, aiLanguage, aiLength } });
    state.settings = data.settings || state.settings;
    toast('Preferences saved.', 'success');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    setBusy(button, false);
  }
};

const saveReminders = async (button) => {
  const reminders = {
    study: page.querySelector('[data-reminder-study]').checked,
    revision: page.querySelector('[data-reminder-revision]').checked,
    planner: page.querySelector('[data-reminder-planner]').checked
  };
  setBusy(button, true, 'Saving…');
  try {
    const data = await api.patch('/api/settings', { settings: { reminders } });
    state.settings = data.settings || state.settings;
    toast('Reminders updated.', 'success');
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    setBusy(button, false);
  }
};

const setTheme = async (theme) => {
  state.theme = theme;
  applyTheme(theme);
  try {
    await api.patch('/api/settings', { theme });
    if (user) setUser({ ...user, theme });
  } catch (error) {
    toast(error.message, 'error');
  }
  render();
};

const render = () => {
  const settings = state.settings || {};
  const reminders = settings.reminders || {};
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Settings</div>
        <div class="page-subtitle">Theme, language, reminders and security</div>
      </div>
    </div>

    <div class="grid grid-2 page-section">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Appearance</div><div class="card-sub">Choose how MyStudy AI looks</div></div>${icon('settings')}</div>
        <div class="segmented" data-theme-picker>
          ${[
            ['dark', 'Dark'],
            ['light', 'Light'],
            ['system', 'System']
          ]
            .map(([value, label]) => `<button data-theme-value="${value}" class="${state.theme === value ? 'active' : ''}">${label}</button>`)
            .join('')}
        </div>
        <p class="hint mt-2">System follows your device appearance setting.</p>
      </div>

      <div class="card">
        <div class="card-head"><div><div class="card-title">Study preferences</div><div class="card-sub">Language and AI answer style</div></div>${icon('sparkles')}</div>
        <div class="form-row">
          <div class="field"><label class="label">App language</label><select class="select" data-language><option value="en" ${settings.language !== 'ml' ? 'selected' : ''}>English</option><option value="ml" ${settings.language === 'ml' ? 'selected' : ''}>Malayalam</option></select></div>
          <div class="field"><label class="label">AI language</label><select class="select" data-ai-language><option value="en" ${settings.aiLanguage !== 'ml' ? 'selected' : ''}>English</option><option value="ml" ${settings.aiLanguage === 'ml' ? 'selected' : ''}>Malayalam</option></select></div>
        </div>
        <div class="field"><label class="label">AI answer length</label><select class="select" data-ai-length>
          <option value="short" ${settings.aiLength === 'short' ? 'selected' : ''}>Short &amp; crisp</option>
          <option value="detailed" ${!settings.aiLength || settings.aiLength === 'detailed' ? 'selected' : ''}>Detailed</option>
          <option value="exam" ${settings.aiLength === 'exam' ? 'selected' : ''}>Exam-style</option>
        </select></div>
        <button class="btn" data-save-prefs>${icon('check')} Save preferences</button>
      </div>

      <div class="card">
        <div class="card-head"><div><div class="card-title">Reminders</div><div class="card-sub">Gentle nudges to keep you on track</div></div>${icon('bell')}</div>
        <div class="stack-sm mb-3">
          <label class="check"><input type="checkbox" data-reminder-study ${reminders.study !== false ? 'checked' : ''} /> Study reminders</label>
          <label class="check"><input type="checkbox" data-reminder-revision ${reminders.revision !== false ? 'checked' : ''} /> Revision reminders</label>
          <label class="check"><input type="checkbox" data-reminder-planner ${reminders.planner !== false ? 'checked' : ''} /> Planner reminders</label>
        </div>
        <button class="btn ghost" data-save-reminders>${icon('check')} Save reminders</button>
      </div>

      <div class="card">
        <div class="card-head"><div><div class="card-title">App lock</div><div class="card-sub">Protect the app with a PIN</div></div><span class="badge ${state.appLock.enabled ? 'green' : 'muted'}">${state.appLock.enabled ? 'On' : 'Off'}</span></div>
        <p class="muted small">${state.appLock.enabled ? `Locks after ${state.appLock.lockAfterMinutes === 0 ? 'you leave the app' : `${state.appLock.lockAfterMinutes} minutes of inactivity`}.` : 'Add a PIN so only you can open MyStudy AI on this device.'}</p>
        <div class="flex mt-2">
          ${state.appLock.enabled ? `<button class="btn ghost" data-change-pin>Change PIN</button><button class="btn danger" data-remove-pin>Disable</button>` : `<button class="btn" data-set-pin>${icon('lock')} Set PIN</button>`}
        </div>
      </div>

      <div class="card">
        <div class="card-head"><div><div class="card-title">Account</div><div class="card-sub">Manage your profile and data</div></div>${icon('profile')}</div>
        <div class="stack-sm">
          <a class="list-row" href="/app/profile.html"><div class="row-icon">${icon('profile')}</div><div class="row-main"><div class="row-title">Profile &amp; password</div><div class="row-sub">Update personal details and sign-in security</div></div></a>
          <a class="list-row" href="/app/backup.html"><div class="row-icon">${icon('backup')}</div><div class="row-main"><div class="row-title">Backup &amp; export</div><div class="row-sub">Download or restore your study data</div></div></a>
        </div>
      </div>
    </div>`;

  page.querySelectorAll('[data-theme-value]').forEach((button) => button.addEventListener('click', () => setTheme(button.dataset.themeValue)));
  page.querySelector('[data-save-prefs]').addEventListener('click', (event) => savePreferences(event.currentTarget));
  page.querySelector('[data-save-reminders]').addEventListener('click', (event) => saveReminders(event.currentTarget));
  page.querySelector('[data-set-pin]')?.addEventListener('click', pinModal);
  page.querySelector('[data-change-pin]')?.addEventListener('click', pinModal);
  page.querySelector('[data-remove-pin]')?.addEventListener('click', removePinModal);
};

const load = async () => {
  try {
    const data = await api.get('/api/settings');
    state = { settings: data.settings || {}, theme: data.theme || savedTheme(), appLock: data.appLock || { enabled: false, lockAfterMinutes: 5 } };
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
