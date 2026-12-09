import { mount } from '../layout.js';
import { api } from '../api.js';
import {
  icon,
  escapeHtml,
  confirmDialog,
  toast,
  setBusy,
  emptyState,
  loadingBlock,
  formatDateTime,
  downloadBlob
} from '../ui.js';

const { page } = await mount({ title: 'Backup & Export', subtitle: 'Create snapshots, export JSON and restore your study data' });

const state = { status: null, backups: [] };

const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
};

const render = () => {
  const counts = state.status?.counts || {};
  const settings = state.status?.settings || {};
  const lastBackup = state.status?.lastBackup;

  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Backup &amp; Export</div>
        <div class="page-subtitle">Keep your notes, subjects, tasks and questions safe</div>
      </div>
      <div class="page-actions">
        <button class="btn ghost" data-export>${icon('download')} Export JSON</button>
        <button class="btn" data-snapshot>${icon('backup')} Create snapshot</button>
      </div>
    </div>

    <div class="grid grid-4 page-section">
      <div class="card stat-card"><div class="stat-icon">${icon('subjects')}</div><div class="stat-value">${counts.subjects || 0}</div><div class="stat-label">Subjects</div></div>
      <div class="card stat-card"><div class="stat-icon">${icon('notes')}</div><div class="stat-value">${counts.notes || 0}</div><div class="stat-label">Notes</div></div>
      <div class="card stat-card"><div class="stat-icon">${icon('planner')}</div><div class="stat-value">${counts.tasks || 0}</div><div class="stat-label">Tasks</div></div>
      <div class="card stat-card"><div class="stat-icon">${icon('bank')}</div><div class="stat-value">${counts.questions || 0}</div><div class="stat-label">Questions</div></div>
    </div>

    <div class="grid grid-2 page-section">
      <div class="card">
        <div class="card-head">
          <div><div class="card-title">Cloud sync status</div><div class="card-sub">Keep a snapshot record in your account</div></div>
          <span class="badge ${settings.autoSync ? 'green' : 'muted'}">${settings.autoSync ? 'Auto sync on' : 'Manual'}</span>
        </div>
        <div class="stack-sm mb-3">
          <label class="check"><input type="checkbox" data-auto-sync ${settings.autoSync ? 'checked' : ''} /> Enable automatic sync metadata</label>
          <div class="small muted">Last synced: ${settings.lastSyncedAt ? formatDateTime(settings.lastSyncedAt) : 'Never'}</div>
          <div class="small muted">Latest snapshot: ${lastBackup ? formatDateTime(lastBackup.createdAt) : 'None yet'}</div>
        </div>
        <button class="btn ghost small" data-sync>${icon('refresh', 14)} Sync now</button>
      </div>

      <div class="card">
        <div class="card-head">
          <div><div class="card-title">Saved snapshots</div><div class="card-sub">Restore your workspace to any previous point</div></div>
          <span class="badge muted">${state.backups.length}</span>
        </div>
        <div class="stack-sm">
          ${
            state.backups
              .map(
                (backup) => `<div class="list-row">
                  <div class="row-icon">${icon('backup')}</div>
                  <div class="row-main">
                    <div class="row-title">${formatDateTime(backup.createdAt)}</div>
                    <div class="row-sub">${backup.counts?.subjects || 0} subjects · ${backup.counts?.notes || 0} notes · ${formatBytes(backup.sizeBytes)}</div>
                  </div>
                  <button class="btn ghost small" data-restore="${backup.id}">Restore</button>
                </div>`
              )
              .join('') ||
            emptyState({
              iconName: 'backup',
              title: 'No snapshots yet',
              text: 'Create your first cloud backup snapshot above.'
            })
          }
        </div>
      </div>
    </div>`;

  page.querySelector('[data-snapshot]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    setBusy(button, true, 'Backing up…');
    try {
      await api.post('/api/backups/snapshot');
      toast('Backup snapshot created.', 'success');
      await load(false);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });

  page.querySelector('[data-export]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    setBusy(button, true, 'Exporting…');
    try {
      const res = await api.raw('/api/backups/export');
      const blob = await res.blob();
      downloadBlob(blob, `mystudy-backup-${new Date().toISOString().slice(0, 10)}.json`);
      toast('Backup JSON downloaded.', 'success');
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      setBusy(button, false);
    }
  });

  page.querySelector('[data-auto-sync]').addEventListener('change', async (event) => {
    try {
      await api.patch('/api/backups/settings', { autoSync: event.target.checked });
      toast('Backup preference saved.', 'success');
      await load(false);
    } catch (error) {
      event.target.checked = !event.target.checked;
      toast(error.message, 'error');
    }
  });

  page.querySelector('[data-sync]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    setBusy(button, true, 'Syncing…');
    try {
      await api.post('/api/backups/sync');
      toast('Workspace synced.', 'success');
      await load(false);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });

  page.querySelectorAll('[data-restore]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Restore this backup?',
        message: 'Your current subjects, notes, tasks and questions will be replaced with this snapshot.',
        confirmText: 'Restore'
      });
      if (!ok) return;
      setBusy(button, true, 'Restoring…');
      try {
        await api.post(`/api/backups/restore/${button.dataset.restore}`);
        toast('Backup restored successfully.', 'success');
        await load(false);
      } catch (error) {
        setBusy(button, false);
        toast(error.message, 'error');
      }
    });
  });
};

const load = async (showLoader = true) => {
  if (showLoader) page.innerHTML = loadingBlock('Loading backup status…');
  try {
    const [status, list] = await Promise.all([api.get('/api/backups/status'), api.get('/api/backups/list')]);
    state.status = status;
    state.backups = list.backups || [];
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
