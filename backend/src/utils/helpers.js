export const startOfDay = (date = new Date()) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

export const addDays = (date, days) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

export const dayKey = (date) => {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const lastNDays = (n) => {
  const days = [];
  const today = startOfDay();
  for (let i = n - 1; i >= 0; i -= 1) {
    days.push(addDays(today, -i));
  }
  return days;
};

export const formatDayLabel = (date) =>
  new Date(date).toLocaleDateString('en-US', { weekday: 'short' });

export const escapeRegex = (value = '') => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const publicUser = (user) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  phone: user.phone,
  educationLevel: user.educationLevel,
  institution: user.institution,
  emailVerified: user.emailVerified,
  theme: user.theme || 'dark',
  settings: user.settings || {},
  appLock: { enabled: Boolean(user.appLock?.enabled), lockAfterMinutes: user.appLock?.lockAfterMinutes ?? 5 },
  backupSettings: user.backupSettings || {},
  createdAt: user.createdAt
});
