import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, promptDialog, toast, setBusy, emptyState, qs } from '../ui.js';

const { page } = await mount({ title: 'Subjects', subtitle: 'Organise modules and topics' });

const colorMap = {
  blue: '#20d9ff',
  green: '#33e6a1',
  purple: '#b026ff',
  orange: '#ff8f5e',
  pink: '#ff35c8',
  teal: '#2dd4bf'
};

let subjects = [];
let selectedSemester = '';

const subjectModal = (subject = null) => {
  const isEdit = Boolean(subject);
  const modal = openModal({
    title: isEdit ? 'Edit subject' : 'Add a subject',
    body: `
      <div class="field">
        <label class="label">Subject name <span class="req">*</span></label>
        <input class="input" data-name placeholder="e.g. Data Structures" value="${escapeHtml(subject?.name || '')}" />
      </div>
      <div class="form-row">
        <div class="field">
          <label class="label">Semester</label>
          <select class="select" data-semester>
            <option value="">Select semester</option>
            ${['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']
              .map((sem) => `<option ${subject?.semester === sem ? 'selected' : ''}>${sem}</option>`)
              .join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Colour</label>
          <div class="flex" data-colors style="padding-top:7px;flex-wrap:wrap">
            ${Object.entries(colorMap)
              .map(
                ([name, hex]) =>
                  `<button type="button" class="chip ${subject?.color === name || (!subject && name === 'blue') ? 'active' : ''}" data-color="${name}" style="padding:5px"><span class="dot" style="background:${hex}"></span></button>`
              )
              .join('')}
          </div>
        </div>
      </div>
      <div class="field">
        <label class="label">Description <span class="muted tiny">(optional)</span></label>
        <textarea class="textarea" data-description placeholder="What is this subject about?">${escapeHtml(subject?.description || '')}</textarea>
      </div>`,
    footer: `<button class="btn" data-save>${isEdit ? 'Save changes' : 'Create subject'}</button>`
  });

  let color = subject?.color || 'blue';
  modal.body.querySelectorAll('[data-color]').forEach((button) => {
    button.addEventListener('click', () => {
      color = button.dataset.color;
      modal.body.querySelectorAll('[data-color]').forEach((item) => item.classList.toggle('active', item === button));
    });
  });

  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const name = modal.body.querySelector('[data-name]').value.trim();
    const description = modal.body.querySelector('[data-description]').value.trim();
    const semester = modal.body.querySelector('[data-semester]').value;
    if (!name) {
      toast('Enter a subject name.', 'error');
      return;
    }
    const button = modal.footerEl.querySelector('[data-save]');
    setBusy(button, true, 'Saving…');
    try {
      if (isEdit) {
        await api.patch(`/api/subjects/${subject._id}`, { name, description, semester, color });
        toast('Subject updated.', 'success');
      } else {
        await api.post('/api/subjects', { name, description, semester, color });
        toast('Subject created.', 'success');
      }
      modal.close();
      load();
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error');
    }
  });
};

const openSubject = async (subjectId) => {
  let subject;
  try {
    const data = await api.get(`/api/subjects/${subjectId}`);
    subject = data.subject;
  } catch (error) {
    toast(error.message, 'error');
    return;
  }

  const renderDetail = (current) => {
    const topicTotal = current.modules.reduce((sum, module) => sum + module.topics.length, 0);
    const topicDone = current.modules.reduce((sum, module) => sum + module.topics.filter((topic) => topic.completed).length, 0);
    return `
      <div class="row-between mb-3">
        <div>
          <div class="flex" style="gap:9px"><span class="dot" style="width:10px;height:10px;border-radius:50%;background:${colorMap[current.color] || '#b026ff'}"></span>
          <strong>${escapeHtml(current.name)}</strong>${current.semester ? `<span class="badge muted">${escapeHtml(current.semester)}</span>` : ''}</div>
          <div class="muted small mt-1">${current.noteCount} notes · ${topicDone}/${topicTotal} topics done · ${current.progress}% complete</div>
        </div>
        <div class="flex">
          <button class="icon-btn" data-edit title="Edit subject">${icon('edit', 16)}</button>
          <button class="icon-btn" data-delete title="Delete subject">${icon('trash', 16)}</button>
        </div>
      </div>
      <div class="progress mb-3"><span style="width:${current.progress}%"></span></div>
      ${current.description ? `<p class="muted small mb-3">${escapeHtml(current.description)}</p>` : ''}
      <div class="row-between mb-2"><span class="card-title" style="font-size:13.5px">Modules</span><button class="btn ghost small" data-add-module>${icon('plus', 14)} Add module</button></div>
      <div class="stack-sm">
        ${current.modules
          .map(
            (module) => `
          <div class="module-block ${module.topics.some((topic) => !topic.completed) || module.topics.length === 0 ? 'open' : ''}">
            <div class="module-head" data-module-toggle>
              <span style="font-weight:600;font-size:13px;flex:1">${escapeHtml(module.name)}</span>
              <span class="badge muted">${module.topics.filter((topic) => topic.completed).length}/${module.topics.length}</span>
              <button class="icon-btn" style="width:28px;height:28px" data-add-topic="${module._id}" title="Add topic">${icon('plus', 14)}</button>
              <button class="icon-btn" style="width:28px;height:28px" data-del-module="${module._id}" title="Delete module">${icon('trash', 13)}</button>
            </div>
            <div class="module-body">
              ${module.description ? `<p class="muted tiny mb-2">${escapeHtml(module.description)}</p>` : ''}
              ${
                module.topics.length
                  ? module.topics
                      .map(
                        (topic) => `<div class="topic-row">
                          <input type="checkbox" style="accent-color:var(--purple);margin-top:3px" ${topic.completed ? 'checked' : ''} data-topic-toggle="${module._id}:${topic._id}" />
                          <span style="flex:1;${topic.completed ? 'text-decoration:line-through;color:var(--muted)' : ''}">${escapeHtml(topic.title)}</span>
                          <button class="icon-btn" style="width:24px;height:24px" data-topic-del="${module._id}:${topic._id}" title="Remove topic">${icon('x', 12)}</button>
                        </div>`
                      )
                      .join('')
                  : '<p class="muted tiny">No topics yet. Add the first topic for this module.</p>'
              }
            </div>
          </div>`
          )
          .join('') || '<p class="muted small">No modules yet. Add modules to break this subject into manageable chunks.</p>'}
      </div>`;
  };

  const modal = openModal({ title: 'Subject details', size: 'wide', body: renderDetail(subject) });

  const refresh = async (fn) => {
    try {
      const data = await fn();
      subject = data.subject || subject;
      modal.body.innerHTML = renderDetail(subject);
      wire();
      load(false);
    } catch (error) {
      toast(error.message, 'error');
    }
  };

  const wire = () => {
    modal.body.querySelectorAll('[data-module-toggle]').forEach((head) => {
      head.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        head.closest('.module-block').classList.toggle('open');
      });
    });
    modal.body.querySelector('[data-edit]').addEventListener('click', () => {
      modal.close();
      subjectModal(subject);
    });
    modal.body.querySelector('[data-delete]').addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Delete subject?',
        message: `"${subject.name}" will be deleted. Notes and questions linked to it will be kept but unlinked.`,
        confirmText: 'Delete subject'
      });
      if (!ok) return;
      try {
        await api.del(`/api/subjects/${subject._id}`);
        toast('Subject deleted.', 'success');
        modal.close();
        load();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
    modal.body.querySelector('[data-add-module]').addEventListener('click', async () => {
      const name = await promptDialog({ title: 'Add module', label: 'Module name', placeholder: 'e.g. Module 1 — Arrays', confirmText: 'Add module' });
      if (!name) return;
      refresh(() => api.post(`/api/subjects/${subject._id}/modules`, { name }));
    });
    modal.body.querySelectorAll('[data-add-topic]').forEach((button) => {
      button.addEventListener('click', async () => {
        const title = await promptDialog({ title: 'Add topic', label: 'Topic', placeholder: 'e.g. Linked lists', confirmText: 'Add topic' });
        if (!title) return;
        refresh(() => api.post(`/api/subjects/${subject._id}/modules/${button.dataset.addTopic}/topics`, { title }));
      });
    });
    modal.body.querySelectorAll('[data-del-module]').forEach((button) => {
      button.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: 'Delete module?', message: 'This module and its topics will be removed.', confirmText: 'Delete' });
        if (!ok) return;
        refresh(() => api.del(`/api/subjects/${subject._id}/modules/${button.dataset.delModule}`));
      });
    });
    modal.body.querySelectorAll('[data-topic-toggle]').forEach((checkbox) => {
      checkbox.addEventListener('change', () => {
        const [moduleId, topicId] = checkbox.dataset.topicToggle.split(':');
        refresh(() => api.patch(`/api/subjects/${subject._id}/modules/${moduleId}/topics/${topicId}`, { completed: checkbox.checked }));
      });
    });
    modal.body.querySelectorAll('[data-topic-del]').forEach((button) => {
      button.addEventListener('click', async () => {
        const [moduleId, topicId] = button.dataset.topicDel.split(':');
        refresh(() => api.del(`/api/subjects/${subject._id}/modules/${moduleId}/topics/${topicId}`));
      });
    });
  };
  wire();
};

const renderList = () => {
  const semesters = [...new Set(subjects.map((subject) => subject.semester).filter(Boolean))].sort();
  const filtered = selectedSemester ? subjects.filter((subject) => subject.semester === selectedSemester) : subjects;
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Subjects</div>
        <div class="page-subtitle">${subjects.length} subject${subjects.length === 1 ? '' : 's'} · track modules, topics and progress</div>
      </div>
      <div class="page-actions"><button class="btn" data-add>${icon('plus')} Add subject</button></div>
    </div>
    ${
      semesters.length
        ? `<div class="flex flex-wrap mb-3">
            <button class="chip ${!selectedSemester ? 'active' : ''}" data-sem="">All semesters</button>
            ${semesters.map((sem) => `<button class="chip ${selectedSemester === sem ? 'active' : ''}" data-sem="${escapeHtml(sem)}">${escapeHtml(sem)}</button>`).join('')}
          </div>`
        : ''
    }
    <div class="grid grid-auto">
      ${filtered
        .map(
          (subject) => `
        <div class="card card-hover" data-subject="${subject._id}" style="cursor:pointer">
          <div class="row-between mb-2">
            <div class="row-icon" style="background:linear-gradient(135deg, ${colorMap[subject.color] || '#b026ff'}33, transparent);color:${colorMap[subject.color] || '#b026ff'}">${icon('subjects')}</div>
            ${subject.semester ? `<span class="badge muted">${escapeHtml(subject.semester)}</span>` : ''}
          </div>
          <div class="card-title">${escapeHtml(subject.name)}</div>
          <div class="card-sub">${subject.modules.length} modules · ${subject.modules.reduce((sum, module) => sum + module.topics.length, 0)} topics</div>
          <div class="row-between mt-3 mb-1"><span class="tiny muted">Progress</span><span class="tiny" style="font-weight:700">${subject.progress}%</span></div>
          <div class="progress thin"><span style="width:${subject.progress}%;background:linear-gradient(90deg, ${colorMap[subject.color] || '#b026ff'}, #20d9ff)"></span></div>
        </div>`
        )
        .join('') || emptyState({
          iconName: 'subjects',
          title: 'No subjects yet',
          text: 'Add your first subject to start organising notes, quizzes and revision.',
          action: '<button class="btn" data-add>Add subject</button>'
        })}
    </div>`;

  page.querySelectorAll('[data-add]').forEach((button) => button.addEventListener('click', () => subjectModal()));
  page.querySelectorAll('[data-subject]').forEach((card) => {
    card.addEventListener('click', () => openSubject(card.dataset.subject));
  });
  page.querySelectorAll('[data-sem]').forEach((chip) => {
    chip.addEventListener('click', () => {
      selectedSemester = chip.dataset.sem;
      renderList();
    });
  });
};

const load = async (showLoader = true) => {
  if (showLoader) page.innerHTML = '<div class="loading-block"><span class="spinner"></span>Loading subjects…</div>';
  try {
    const data = await api.get('/api/subjects');
    subjects = data.subjects;
    const requestedId = new URLSearchParams(location.search).get('id');
    if (requestedId && subjects.some((s) => s._id === requestedId)) {
      await openSubject(requestedId);
    } else {
      renderList();
    }
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
void qs;
