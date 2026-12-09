import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, toast, setBusy, emptyState, formatDate, qs } from '../ui.js';

const { page } = await mount({ title: 'Flashcards', subtitle: 'Spaced repetition, built in' });

const state = { view: 'study', cards: [], allCards: [], subjects: [], index: 0, flipped: false, dueCount: 0, sessionDone: 0 };

const generateModal = () => {
  const modal = openModal({
    title: 'Generate flashcards',
    body: `
      <div class="form-row">
        <div class="field">
          <label class="label">Subject <span class="req">*</span></label>
          <input class="input" data-subject list="flash-subjects" placeholder="e.g. Data Structures" />
          <datalist id="flash-subjects">${state.subjects.map((subject) => `<option value="${escapeHtml(subject.name)}"></option>`).join('')}</datalist>
        </div>
        <div class="field">
          <label class="label">Module <span class="muted tiny">(optional)</span></label>
          <input class="input" data-module placeholder="e.g. Module 2" />
        </div>
      </div>
      <div class="field">
        <label class="label">Focus topic <span class="muted tiny">(optional)</span></label>
        <input class="input" data-topic placeholder="e.g. Sorting algorithms" />
      </div>
      <div class="form-row">
        <div class="field">
          <label class="label">Number of cards</label>
          <select class="select" data-count><option>6</option><option selected>10</option><option>12</option><option>15</option><option>20</option></select>
        </div>
        <div class="field">
          <label class="label">Language</label>
          <select class="select" data-language><option value="en">English</option><option value="ml">Malayalam</option></select>
        </div>
      </div>`,
    footer: `<button class="btn" data-generate>${icon('sparkles')} Generate cards</button>`
  });
  modal.footerEl.querySelector('[data-generate]').addEventListener('click', async () => {
    const subjectName = modal.body.querySelector('[data-subject]').value.trim();
    if (!subjectName) {
      toast('Enter a subject name.', 'error');
      return;
    }
    const match = state.subjects.find((subject) => subject.name.toLowerCase() === subjectName.toLowerCase());
    const button = modal.footerEl.querySelector('[data-generate]');
    setBusy(button, true, 'Creating flashcards…');
    try {
      await api.post('/api/flashcards/generate', {
        subjectName,
        moduleName: modal.body.querySelector('[data-module]').value.trim(),
        topic: modal.body.querySelector('[data-topic]').value.trim(),
        numCards: Number(modal.body.querySelector('[data-count]').value),
        language: modal.body.querySelector('[data-language]').value,
        subjectId: match?._id || null
      });
      modal.close();
      toast('Flashcards generated.', 'success');
      load();
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error', 6000);
    }
  });
};

const manualModal = () => {
  const modal = openModal({
    title: 'Add a flashcard',
    body: `
      <div class="field"><label class="label">Front (question)</label><textarea class="textarea" data-front placeholder="What is…?"></textarea></div>
      <div class="field"><label class="label">Back (answer)</label><textarea class="textarea" data-back placeholder="The answer…"></textarea></div>
      <div class="form-row">
        <div class="field"><label class="label">Subject</label><input class="input" data-subject list="manual-subjects" placeholder="Subject" /><datalist id="manual-subjects">${state.subjects.map((subject) => `<option value="${escapeHtml(subject.name)}"></option>`).join('')}</datalist></div>
        <div class="field"><label class="label">Module</label><input class="input" data-module placeholder="Module" /></div>
      </div>`,
    footer: `<button class="btn" data-save>${icon('check')} Add card</button>`
  });
  modal.footerEl.querySelector('[data-save]').addEventListener('click', async () => {
    const front = modal.body.querySelector('[data-front]').value.trim();
    const back = modal.body.querySelector('[data-back]').value.trim();
    if (!front || !back) {
      toast('Enter both sides of the card.', 'error');
      return;
    }
    const subjectName = modal.body.querySelector('[data-subject]').value.trim();
    const match = state.subjects.find((subject) => subject.name.toLowerCase() === subjectName.toLowerCase());
    try {
      await api.post('/api/flashcards', { front, back, subjectName, subjectId: match?._id || null, moduleName: modal.body.querySelector('[data-module]').value.trim() });
      toast('Flashcard added.', 'success');
      modal.close();
      load();
    } catch (error) {
      toast(error.message, 'error');
    }
  });
};

const review = async (result) => {
  const card = state.cards[state.index];
  try {
    const data = await api.post(`/api/flashcards/${card._id}/review`, { result });
    state.sessionDone += 1;
    state.flipped = false;
    if (state.index + 1 >= state.cards.length) {
      renderStudy(true);
    } else {
      state.index += 1;
      renderStudy();
    }
    state.dueCount = data.dueCount;
  } catch (error) {
    toast(error.message, 'error');
  }
};

const renderStudy = (finished = false) => {
  const cards = state.cards;
  const due = state.dueCount;
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Flashcards</div>
        <div class="page-subtitle">${due} card${due === 1 ? '' : 's'} due · spaced repetition schedule</div>
      </div>
      <div class="page-actions">
        <button class="btn ghost" data-manage>${icon('list')} Manage cards</button>
        <button class="btn" data-generate>${icon('sparkles')} Generate</button>
      </div>
    </div>
    ${
      finished
        ? `<div class="card center" style="padding:46px 24px;max-width:620px;margin:0 auto">
            <div class="stat-icon" style="margin:0 auto 16px;width:58px;height:58px;border-radius:18px;color:var(--green)">${icon('check', 28)}</div>
            <h2 style="font-size:24px">Session complete!</h2>
            <p class="muted mt-2">You reviewed ${state.sessionDone} card${state.sessionDone === 1 ? '' : 's'}. Cards marked "got it" will return later; "again" cards come back soon.</p>
            <div class="flex mt-3" style="justify-content:center"><button class="btn ghost" data-manage>Manage cards</button><button class="btn" data-refresh>Review more</button></div>
          </div>`
        : cards.length
          ? `<div class="flashcard-stage">
              <div class="flashcard-3d ${state.flipped ? 'flipped' : ''}" data-card>
                <div class="flashcard-face">
                  <span class="fc-label">Question · Card ${state.index + 1} of ${cards.length}</span>
                  <div class="fc-text">${escapeHtml(cards[state.index].front)}</div>
                  <span class="muted tiny mt-2">Tap to reveal the answer</span>
                </div>
                <div class="flashcard-face back">
                  <span class="fc-label">Answer</span>
                  <div class="fc-text smaller">${escapeHtml(cards[state.index].back)}</div>
                </div>
              </div>
              <div class="flashcard-progress">
                <span class="badge muted">${escapeHtml(cards[state.index].subjectName || 'General')}${cards[state.index].moduleName ? ` · ${escapeHtml(cards[state.index].moduleName)}` : ''}</span>
              </div>
              <div class="flex mt-3" style="justify-content:center">
                <button class="btn ghost" data-again>${icon('refresh')} Again</button>
                <button class="btn" data-known>${icon('check')} Got it</button>
              </div>
              <div class="progress thin mt-3" style="max-width:620px;margin:20px auto 0"><span style="width:${(state.index / cards.length) * 100}%"></span></div>
            </div>`
          : emptyState({
              iconName: 'flashcards',
              title: 'No cards due right now',
              text: 'Generate flashcards for a subject or add your own. Cards you get right will be scheduled further into the future.',
              action: `<button class="btn" data-generate>Generate flashcards</button><button class="btn ghost mt-2" data-manage>Manage cards</button>`
            })
    }`;

  page.querySelectorAll('[data-generate]').forEach((button) => button.addEventListener('click', generateModal));
  page.querySelectorAll('[data-manage]').forEach((button) => button.addEventListener('click', () => {
    state.view = 'manage';
    renderManage();
  }));
  page.querySelector('[data-refresh]')?.addEventListener('click', load);
  const card = page.querySelector('[data-card]');
  card?.addEventListener('click', () => {
    state.flipped = !state.flipped;
    card.classList.toggle('flipped', state.flipped);
  });
  page.querySelector('[data-known]')?.addEventListener('click', () => review('known'));
  page.querySelector('[data-again]')?.addEventListener('click', () => review('review'));
};

const renderManage = () => {
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Manage flashcards</div>
        <div class="page-subtitle">${state.allCards.length} card${state.allCards.length === 1 ? '' : 's'} in your collection</div>
      </div>
      <div class="page-actions">
        <button class="btn ghost" data-study>${icon('play')} Study due</button>
        <button class="btn ghost" data-add>${icon('plus')} Add card</button>
        <button class="btn" data-generate>${icon('sparkles')} Generate</button>
      </div>
    </div>
    <div class="grid grid-2">
      ${state.allCards
        .map(
          (card) => `<div class="card">
            <div class="row-between mb-1">
              <span class="badge ${card.status === 'known' ? 'green' : card.status === 'review' ? 'yellow' : 'muted'}">${escapeHtml(card.status)}</span>
              <button class="icon-btn" style="width:28px;height:28px" data-del="${card._id}" title="Delete">${icon('trash', 14)}</button>
            </div>
            <p style="font-weight:600;font-size:13.5px">${escapeHtml(card.front)}</p>
            <p class="muted small mt-2" style="border-top:1px solid var(--border);padding-top:10px">${escapeHtml(card.back)}</p>
            <div class="muted tiny mt-2">${escapeHtml(card.subjectName || 'General')} · reviewed ${card.reviewCount} time${card.reviewCount === 1 ? '' : 's'} · next ${formatDate(card.nextReviewAt)}</div>
          </div>`
        )
        .join('') || '<p class="muted">No cards yet. Generate some to get started.</p>'}
    </div>`;
  page.querySelector('[data-study]').addEventListener('click', () => {
    state.view = 'study';
    load();
  });
  page.querySelector('[data-add]').addEventListener('click', manualModal);
  page.querySelector('[data-generate]').addEventListener('click', generateModal);
  page.querySelectorAll('[data-del]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Delete flashcard?', message: 'This card will be removed from your collection.', confirmText: 'Delete card' });
      if (!ok) return;
      try {
        await api.del(`/api/flashcards/${button.dataset.del}`);
        state.allCards = state.allCards.filter((card) => card._id !== button.dataset.del);
        toast('Flashcard deleted.', 'success');
        renderManage();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const load = async () => {
  page.innerHTML = '<div class="loading-block"><span class="spinner"></span>Loading flashcards…</div>';
  try {
    const [dueData, allData, subjectData] = await Promise.all([
      api.get('/api/flashcards?due=true'),
      api.get('/api/flashcards'),
      api.get('/api/subjects')
    ]);
    state.cards = dueData.cards;
    state.dueCount = dueData.dueCount;
    state.allCards = allData.cards;
    state.subjects = subjectData.subjects;
    state.index = 0;
    state.flipped = false;
    state.sessionDone = 0;
    if (state.view === 'manage') renderManage();
    else renderStudy();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
void qs;
