import { api, setSession, hasSession } from '../api.js';
import { icon, escapeHtml, qs, setBusy, toast } from '../ui.js';
import { brandMark, applyTheme, savedTheme } from '../layout.js';

applyTheme(savedTheme());

const page = document.body.dataset.auth;
const root = qs('#auth-root');

if (hasSession() && ['login', 'register', 'forgot-password'].includes(page)) {
  location.replace('/app/dashboard.html');
}

const visual = `
  <aside class="auth-visual">
    <div class="auth-quote">
      <div class="hero-eyebrow">✨ Your AI study companion</div>
      <h2>Everything you need to <span class="text-grad">ace your semester</span>.</h2>
      <p>Notes, AI explanations, quizzes, flashcards, question papers and a planner that keeps you on track — together in one place.</p>
      <div class="auth-features">
        <div class="auth-feature"><div class="af-icon">${icon('sparkles')}</div><span>AI tutor that explains concepts in seconds</span></div>
        <div class="auth-feature"><div class="af-icon">${icon('quiz')}</div><span>Practice quizzes and spaced-repetition flashcards</span></div>
        <div class="auth-feature"><div class="af-icon">${icon('planner')}</div><span>Smart planner, revision targets and progress analytics</span></div>
        <div class="auth-feature"><div class="af-icon">${icon('backup')}</div><span>Your notes stay synced and available offline</span></div>
      </div>
    </div>
  </aside>`;

const panel = (content) => `
  <main class="auth-panel">
    <div class="auth-card">
      <a href="/" class="brand-row" style="text-decoration:none;color:inherit">
        ${brandMark(40)}
        <div>
          <div class="brand-name">MyStudy <span>AI</span></div>
          <div class="brand-tag">Learn smarter</div>
        </div>
      </a>
      ${content}
    </div>
  </main>`;

const formError = '<div class="form-error" data-error></div>';

const showError = (message) => {
  const box = qs('[data-error]');
  if (!box) {
    toast(message, 'error');
    return;
  }
  box.textContent = message;
  box.classList.add('show');
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

const passwordField = (id, label, autocomplete = 'current-password', placeholder = 'Enter your password') => `
  <div class="field">
    <label class="label" for="${id}">${label} <span class="req">*</span></label>
    <div class="password-wrap">
      <input class="input" id="${id}" name="${id}" type="password" autocomplete="${autocomplete}" placeholder="${placeholder}" required />
      <button type="button" class="password-toggle" data-toggle-password="${id}" aria-label="Show password">${icon('eye')}</button>
    </div>
  </div>`;

const wirePasswordToggles = () => {
  document.querySelectorAll('[data-toggle-password]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.getElementById(button.dataset.togglePassword);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.innerHTML = icon(show ? 'eyeOff' : 'eye');
      button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });
};

const renderLogin = async () => {
  root.innerHTML = visual + panel(`
    <h1 class="auth-title">Welcome back</h1>
    <p class="auth-sub">Sign in to continue studying with MyStudy AI.</p>
    ${formError}
    <form data-form novalidate>
      <div class="field">
        <label class="label" for="email">Email address <span class="req">*</span></label>
        <input class="input" id="email" name="email" type="email" autocomplete="email" placeholder="you@example.com" required />
      </div>
      ${passwordField('password', 'Password')}
      <div class="row-between mb-3">
        <label class="check"><input type="checkbox" name="rememberMe" /> Remember me</label>
        <a href="/forgot-password.html" class="small" style="font-weight:600">Forgot password?</a>
      </div>
      <button class="btn wide" type="submit" data-submit>Sign in</button>
    </form>
    <p class="auth-alt">New to MyStudy AI? <a href="/register.html">Create a free account</a></p>
    <p class="auth-note">By signing in you agree to keep your account credentials private. Your data is stored securely.</p>
  `);
  wirePasswordToggles();

  const form = qs('[data-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = qs('[data-submit]');
    const email = form.email.value.trim();
    const password = form.password.value;
    const rememberMe = form.rememberMe.checked;
    if (!email || !password) {
      showError('Enter your email and password.');
      return;
    }
    setBusy(button, true, 'Signing in…');
    try {
      const data = await api.post('/api/auth/login', { email, password, rememberMe });
      setSession(data.accessToken, data.user);
      location.replace('/app/dashboard.html');
    } catch (error) {
      setBusy(button, false);
      showError(error.message || 'Could not sign in.');
      if (error.code === 'EMAIL_NOT_VERIFIED') {
        const resend = document.createElement('button');
        resend.type = 'button';
        resend.className = 'btn ghost small mt-2';
        resend.textContent = 'Resend verification email';
        resend.addEventListener('click', async () => {
          try {
            const result = await api.post('/api/auth/resend-verification', { email });
            if (result.devVerificationUrl) {
              toast('Email not configured. Use the verification link shown in the browser console.', 'info', 6000);
              console.log('Verification link:', result.devVerificationUrl);
            } else {
              toast('Verification email sent. Check your inbox.', 'success');
            }
          } catch (resendError) {
            toast(resendError.message, 'error');
          }
        });
        qs('[data-error]').after(resend);
      }
    }
  });
};

const renderRegister = async () => {
  let config = { verificationRequired: false, mailConfigured: false };
  try {
    config = await api.get('/api/auth/config');
  } catch {
    // use defaults
  }

  root.innerHTML = visual + panel(`
    <h1 class="auth-title">Create your account</h1>
    <p class="auth-sub">Start your AI-powered study journey — it's free.</p>
    ${formError}
    <form data-form novalidate>
      <div class="field">
        <label class="label" for="name">Full name <span class="req">*</span></label>
        <input class="input" id="name" name="name" type="text" autocomplete="name" placeholder="Your full name" required />
      </div>
      <div class="form-row">
        <div class="field">
          <label class="label" for="phone">Mobile number <span class="req">*</span></label>
          <input class="input" id="phone" name="phone" type="tel" autocomplete="tel" placeholder="+91 98765 43210" required />
        </div>
        <div class="field">
          <label class="label" for="educationLevel">Education <span class="req">*</span></label>
          <select class="select" id="educationLevel" name="educationLevel" required>
            <option value="">Select level</option>
            <option>Higher Secondary</option>
            <option>B.Tech</option>
            <option>B.Sc</option>
            <option>B.Com</option>
            <option>B.A</option>
            <option>BCA</option>
            <option>BBA</option>
            <option>MCA</option>
            <option>MBA</option>
            <option>M.Tech</option>
            <option>Other</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label class="label" for="email">Email address <span class="req">*</span></label>
        <input class="input" id="email" name="email" type="email" autocomplete="email" placeholder="you@example.com" required />
      </div>
      <div class="field">
        <label class="label" for="institution">College / institution <span class="muted tiny">(optional)</span></label>
        <input class="input" id="institution" name="institution" type="text" placeholder="Your college name" />
      </div>
      ${passwordField('password', 'Password', 'new-password', 'At least 8 characters with a number')}
      <div class="strength" data-strength><span></span><span></span><span></span><span></span></div>
      <div class="hint mb-3">Use at least 8 characters, including a letter and a number.</div>
      ${passwordField('confirmPassword', 'Confirm password', 'new-password', 'Re-enter your password')}
      <label class="check mb-3"><input type="checkbox" name="terms" required /> I agree to use MyStudy AI responsibly and keep my account secure.</label>
      <button class="btn wide" type="submit" data-submit>Create account</button>
    </form>
    <p class="auth-alt">Already have an account? <a href="/login.html">Sign in</a></p>
    <p class="auth-note">${config.verificationRequired ? 'We will email you a verification link before you can sign in.' : 'You can start studying right away — no email verification needed.'}</p>
  `);
  wirePasswordToggles();

  const form = qs('[data-form]');
  const strengthBars = [...document.querySelectorAll('[data-strength] span')];
  form.password.addEventListener('input', () => {
    const value = form.password.value;
    let score = 0;
    if (value.length >= 8) score += 1;
    if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
    if (/[0-9]/.test(value)) score += 1;
    if (/[^A-Za-z0-9]/.test(value) || value.length >= 12) score += 1;
    const colors = ['#ff5c7a', '#ffd166', '#20d9ff', '#33e6a1'];
    strengthBars.forEach((bar, index) => {
      bar.style.background = index < score ? colors[Math.max(score - 1, 0)] : 'rgba(255,255,255,0.1)';
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = qs('[data-submit]');
    const payload = {
      name: form.elements.namedItem('name').value.trim(),
      email: form.email.value.trim(),
      phone: form.phone.value.trim(),
      educationLevel: form.educationLevel.value,
      institution: form.institution.value.trim(),
      password: form.password.value,
      confirmPassword: form.confirmPassword.value
    };
    if (!payload.name || !payload.email || !payload.phone || !payload.educationLevel) {
      showError('Please fill in all required fields.');
      return;
    }
    if (!form.terms.checked) {
      showError('Please accept the terms to continue.');
      return;
    }
    if (payload.password.length < 8 || !/[A-Za-z]/.test(payload.password) || !/[0-9]/.test(payload.password)) {
      showError('Password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (payload.password !== payload.confirmPassword) {
      showError('Passwords do not match.');
      return;
    }
    setBusy(button, true, 'Creating account…');
    try {
      const data = await api.post('/api/auth/register', payload);
      if (data.requiresEmailVerification) {
        root.innerHTML = visual + panel(`
          <div class="empty" style="padding:20px 0">
            <div class="empty-icon" style="background:rgba(32,217,255,.12);color:var(--cyan)">${icon('bell', 26)}</div>
            <h2 style="font-size:22px">Check your inbox</h2>
            <p>We sent a verification link to <strong>${escapeHtml(data.email)}</strong>. Verify your email to sign in.</p>
            ${data.devVerificationUrl ? `<a class="btn mt-2" href="${escapeHtml(data.devVerificationUrl)}">Verify now (dev mode)</a>` : ''}
            <p class="auth-alt"><a href="/login.html">Back to sign in</a></p>
          </div>
        `);
        return;
      }
      setSession(data.accessToken, data.user);
      toast('Account created. Welcome to MyStudy AI!', 'success');
      location.replace('/app/dashboard.html');
    } catch (error) {
      setBusy(button, false);
      showError(error.message || 'Could not create your account.');
    }
  });
};

const renderForgot = () => {
  root.innerHTML = visual + panel(`
    <h1 class="auth-title">Reset your password</h1>
    <p class="auth-sub">Enter your account email and we'll send you a reset link.</p>
    ${formError}
    <form data-form novalidate>
      <div class="field">
        <label class="label" for="email">Email address <span class="req">*</span></label>
        <input class="input" id="email" name="email" type="email" autocomplete="email" placeholder="you@example.com" required />
      </div>
      <button class="btn wide" type="submit" data-submit>Send reset link</button>
    </form>
    <p class="auth-alt"><a href="/login.html">Back to sign in</a></p>
  `);
  const form = qs('[data-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = qs('[data-submit]');
    const email = form.email.value.trim();
    if (!email) return showError('Enter your email address.');
    setBusy(button, true, 'Sending…');
    try {
      const result = await api.post('/api/auth/forgot-password', { email }, { timeout: 20000 });
      setBusy(button, false);
      if (result.devResetUrl) {
        root.innerHTML = visual + panel(`
          <div class="empty" style="padding:20px 0">
            <div class="empty-icon">${icon('check', 26)}</div>
            <h2 style="font-size:22px">Reset link ready</h2>
            <p>Email is not configured on this server, so use the development reset link below.</p>
            <a class="btn mt-2" href="${escapeHtml(result.devResetUrl)}">Open reset page</a>
            <p class="auth-alt"><a href="/login.html">Back to sign in</a></p>
          </div>
        `);
      } else {
        toast('If that email exists, a reset link has been sent.', 'success');
        qs('[data-error]')?.classList.remove('show');
        form.reset();
      }
    } catch (error) {
      setBusy(button, false);
      showError(error.message);
    }
  });
};

const renderReset = () => {
  const token = new URLSearchParams(location.search).get('token');
  if (!token) {
    root.innerHTML = visual + panel(`
      <div class="empty" style="padding:20px 0">
        <div class="empty-icon" style="color:var(--red)">${icon('alert', 26)}</div>
        <h2 style="font-size:22px">Invalid reset link</h2>
        <p>This link is missing its token. Request a new password reset email.</p>
        <a class="btn mt-2" href="/forgot-password.html">Request new link</a>
      </div>
    `);
    return;
  }
  root.innerHTML = visual + panel(`
    <h1 class="auth-title">Choose a new password</h1>
    <p class="auth-sub">Make it strong — at least 8 characters with a letter and a number.</p>
    ${formError}
    <form data-form novalidate>
      ${passwordField('password', 'New password', 'new-password', 'Enter a new password')}
      ${passwordField('confirmPassword', 'Confirm new password', 'new-password', 'Re-enter the new password')}
      <button class="btn wide" type="submit" data-submit>Update password</button>
    </form>
    <p class="auth-alt"><a href="/login.html">Back to sign in</a></p>
  `);
  wirePasswordToggles();
  const form = qs('[data-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = qs('[data-submit]');
    const password = form.password.value;
    if (password !== form.confirmPassword.value) return showError('Passwords do not match.');
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      return showError('Password must be at least 8 characters and include a letter and a number.');
    }
    setBusy(button, true, 'Updating…');
    try {
      await api.post('/api/auth/reset-password', { token, password, confirmPassword: form.confirmPassword.value });
      root.innerHTML = visual + panel(`
        <div class="empty" style="padding:20px 0">
          <div class="empty-icon" style="color:var(--green)">${icon('check', 26)}</div>
          <h2 style="font-size:22px">Password updated</h2>
          <p>Your password has been changed. Sign in with your new password.</p>
          <a class="btn mt-2" href="/login.html">Sign in</a>
        </div>
      `);
    } catch (error) {
      setBusy(button, false);
      showError(error.message);
    }
  });
};

const renderVerify = async () => {
  const token = new URLSearchParams(location.search).get('token');
  root.innerHTML = visual + panel(`
    <div class="loading-block" style="min-height:260px"><span class="spinner"></span>Verifying your email…</div>
  `);
  if (!token) {
    root.innerHTML = visual + panel(`
      <div class="empty" style="padding:20px 0">
        <div class="empty-icon" style="color:var(--red)">${icon('alert', 26)}</div>
        <h2 style="font-size:22px">Invalid verification link</h2>
        <p>The link is missing its token. Please use the link from your email or resend it.</p>
        <a class="btn mt-2" href="/login.html">Back to sign in</a>
      </div>
    `);
    return;
  }
  try {
    await api.post('/api/auth/verify-email', { token });
    root.innerHTML = visual + panel(`
      <div class="empty" style="padding:20px 0">
        <div class="empty-icon" style="color:var(--green)">${icon('check', 26)}</div>
        <h2 style="font-size:22px">Email verified</h2>
        <p>Your email address is verified. You can now sign in to MyStudy AI.</p>
        <a class="btn mt-2" href="/login.html">Sign in</a>
      </div>
    `);
  } catch (error) {
    root.innerHTML = visual + panel(`
      <div class="empty" style="padding:20px 0">
        <div class="empty-icon" style="color:var(--red)">${icon('alert', 26)}</div>
        <h2 style="font-size:22px">Verification failed</h2>
        <p>${escapeHtml(error.message || 'This link is invalid or expired.')}</p>
        <a class="btn mt-2" href="/login.html">Back to sign in</a>
      </div>
    `);
  }
};

const renderers = {
  login: renderLogin,
  register: renderRegister,
  'forgot-password': renderForgot,
  'reset-password': renderReset,
  'verify-email': renderVerify
};

const render = renderers[page] || renderLogin;
render();
