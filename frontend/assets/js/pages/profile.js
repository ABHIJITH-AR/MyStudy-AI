import { mount } from '../layout.js';
import { api, setUser } from '../api.js';
import { icon, escapeHtml, confirmDialog, toast, setBusy, formatDateTime, loadingBlock } from '../ui.js';

const { page, user: initialUser } = await mount({ title: 'Profile', subtitle: 'Manage your account details, password and active sessions' });

const state = { user: initialUser, sessions: [] };

const render = () => {
  const user = state.user || {};
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Profile</div>
        <div class="page-subtitle">${escapeHtml(user.email || '')}</div>
      </div>
    </div>

    <div class="grid grid-2 page-section">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Personal details</div><div class="card-sub">Update your name and academic info</div></div>${icon('profile')}</div>
        <form data-profile-form>
          <div class="field"><label class="label">Full name <span class="req">*</span></label><input class="input" name="name" value="${escapeHtml(user.name || '')}" required /></div>
          <div class="field"><label class="label">Mobile number <span class="req">*</span></label><input class="input" name="phone" value="${escapeHtml(user.phone || '')}" required /></div>
          <div class="form-row">
            <div class="field"><label class="label">Education level</label><input class="input" name="educationLevel" value="${escapeHtml(user.educationLevel || '')}" /></div>
            <div class="field"><label class="label">Institution</label><input class="input" name="institution" value="${escapeHtml(user.institution || '')}" /></div>
          </div>
          <button class="btn" type="submit" data-save-profile>${icon('check')} Save profile</button>
        </form>
      </div>

      <div class="card">
        <div class="card-head"><div><div class="card-title">Change password</div><div class="card-sub">Update your account password</div></div>${icon('lock')}</div>
        <form data-password-form>
          <div class="field"><label class="label">Current password <span class="req">*</span></label><input class="input" type="password" name="currentPassword" autocomplete="current-password" required /></div>
          <div class="field"><label class="label">New password <span class="req">*</span></label><input class="input" type="password" name="newPassword" autocomplete="new-password" placeholder="At least 8 characters with letters &amp; numbers" required /></div>
          <div class="field"><label class="label">Confirm password <span class="req">*</span></label><input class="input" type="password" name="confirmPassword" autocomplete="new-password" required /></div>
          <button class="btn" type="submit" data-save-password>${icon('lock')} Update password</button>
        </form>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div><div class="card-title">Active sessions</div><div class="card-sub">Devices currently signed in to your account</div></div>
        ${state.sessions.length > 1 ? '<button class="btn ghost small" data-revoke-others>Sign out other devices</button>' : ''}
      </div>
      <div class="stack-sm">
        ${state.sessions
          .map(
            (session) => `<div class="list-row">
              <div class="row-icon">${icon('lock')}</div>
              <div class="row-main">
                <div class="row-title">${escapeHtml(session.userAgent)}${session.current ? ' <span class="badge green">This device</span>' : ''}</div>
                <div class="row-sub">Signed in ${formatDateTime(session.createdAt)} · Expires ${formatDateTime(session.expiresAt)}</div>
              </div>
              <button class="btn ghost small" data-revoke="${session.id}">Revoke</button>
            </div>`
          )
          .join('') || '<p class="muted small">No active sessions found.</p>'}
      </div>
    </div>`;

  const profileForm = page.querySelector('[data-profile-form]');
  profileForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = page.querySelector('[data-save-profile]');
    const payload = {
      name: profileForm.name.value.trim(),
      phone: profileForm.phone.value.trim(),
      educationLevel: profileForm.educationLevel.value.trim(),
      institution: profileForm.institution.value.trim()
    };
    setBusy(button, true, 'Saving…');
    try {
      const data = await api.patch('/api/users/profile', payload);
      state.user = data.user;
      setUser(data.user);
      toast('Profile updated.', 'success');
      render();
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });

  const passwordForm = page.querySelector('[data-password-form]');
  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = page.querySelector('[data-save-password]');
    const payload = {
      currentPassword: passwordForm.currentPassword.value,
      newPassword: passwordForm.newPassword.value,
      confirmPassword: passwordForm.confirmPassword.value
    };
    if (payload.newPassword !== payload.confirmPassword) {
      toast('Passwords do not match.', 'error');
      return;
    }
    setBusy(button, true, 'Updating…');
    try {
      const data = await api.patch('/api/users/password', payload);
      toast(data.message || 'Password updated.', 'success');
      passwordForm.reset();
      await loadSessions();
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      setBusy(button, false);
    }
  });

  page.querySelector('[data-revoke-others]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Sign out other devices?',
      message: 'All sessions except your current browser will be signed out.',
      confirmText: 'Sign out others'
    });
    if (!ok) return;
    try {
      const data = await api.del('/api/users/sessions');
      toast(data.message || 'Other sessions signed out.', 'success');
      await loadSessions();
    } catch (error) {
      toast(error.message, 'error');
    }
  });

  page.querySelectorAll('[data-revoke]').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        const data = await api.del(`/api/users/sessions/${button.dataset.revoke}`);
        if (data.currentRevoked) {
          location.replace('/login.html');
          return;
        }
        toast('Session revoked.', 'success');
        await loadSessions();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const loadSessions = async () => {
  try {
    const data = await api.get('/api/users/sessions');
    state.sessions = data.sessions || [];
    render();
  } catch (error) {
    toast(error.message, 'error');
  }
};

page.innerHTML = loadingBlock('Loading profile…');
loadSessions();
