import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, openModal, confirmDialog, toast, setBusy, formatDate, copyText } from '../ui.js';

const { page } = await mount({ title: 'Diagrams', subtitle: 'Turn concepts into clear Mermaid diagrams' });

const state = { diagrams: [] };
let mermaidApi = null;

const getMermaid = async () => {
  const isLight = document.documentElement.dataset.theme === 'light';
  if (!mermaidApi) {
    const mod = await import('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs');
    mermaidApi = mod.default;
  }
  mermaidApi.initialize({ startOnLoad: false, theme: isLight ? 'default' : 'dark', securityLevel: 'strict' });
  return mermaidApi;
};

const diagramModal = async (diagram) => {
  const modal = openModal({
    title: diagram.title || 'Diagram',
    size: 'wide',
    body: `
      <div class="mb-3" data-preview style="background:var(--card);border:1px solid var(--border);padding:16px;border-radius:12px;min-height:140px;overflow:auto;display:grid;place-items:center">
        <span class="muted small"><span class="spinner"></span> Rendering diagram…</span>
      </div>
      <details class="mb-2"><summary class="tiny muted" style="cursor:pointer">Mermaid source</summary><pre style="white-space:pre-wrap;background:var(--card);border:1px solid var(--border);padding:12px;border-radius:10px;font-size:12px;max-height:240px;overflow:auto;margin-top:8px" data-source>${escapeHtml(diagram.mermaid)}</pre></details>
      ${diagram.explanation ? `<div><div class="tiny muted">Explanation</div><p class="small mt-1">${escapeHtml(diagram.explanation)}</p></div>` : ''}`,
    footer: `<button class="btn ghost" data-copy>${icon('copy')} Copy code</button><button class="btn" data-close-modal>Close</button>`
  });
  modal.footerEl.querySelector('[data-close-modal]').addEventListener('click', () => modal.close());
  modal.footerEl.querySelector('[data-copy]').addEventListener('click', () => copyText(diagram.mermaid));

  const preview = modal.body.querySelector('[data-preview]');
  try {
    const mermaid = await getMermaid();
    const renderId = `msai-diagram-${Date.now()}`;
    const { svg } = await mermaid.render(renderId, diagram.mermaid);
    preview.innerHTML = svg;
  } catch {
    preview.innerHTML = `<p class="muted small center">Visual preview could not load right now. Expand <strong>Mermaid source</strong> below or copy the code.</p>`;
  }
};

const render = () => {
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Diagrams</div>
        <div class="page-subtitle">Flowcharts, mind maps and concept diagrams</div>
      </div>
    </div>

    <div class="grid page-section" style="grid-template-columns:1fr 1fr;align-items:start">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Generate a diagram</div><div class="card-sub">Describe the concept you want to visualise</div></div></div>
        <div class="field"><label class="label">Topic <span class="req">*</span></label><input class="input" data-topic placeholder="e.g. OSI model layers" /></div>
        <div class="form-row">
          <div class="field"><label class="label">Diagram type</label><select class="select" data-type><option value="flowchart">Flowchart</option><option value="mindmap">Mind map</option><option value="sequence">Sequence</option><option value="classDiagram">Class diagram</option><option value="stateDiagram">State diagram</option></select></div>
          <div class="field"><label class="label">Language</label><select class="select" data-language><option value="en">English</option><option value="ml">Malayalam</option></select></div>
        </div>
        <div class="field"><label class="label">Extra instructions <span class="muted tiny">(optional)</span></label><textarea class="textarea" data-instructions placeholder="e.g. Keep it simple, show 7 layers with one example protocol each"></textarea></div>
        <button class="btn wide" data-generate>${icon('sparkles')} Generate diagram</button>
      </div>

      <div class="card">
        <div class="card-head"><div><div class="card-title">Saved diagrams</div><div class="card-sub">Recent generations</div></div><span class="badge muted">${state.diagrams.length}</span></div>
        <div class="stack-sm">
          ${state.diagrams
            .map(
              (diagram) => `<div class="list-row">
                <div class="row-icon">${icon('diagram')}</div>
                <div class="row-main"><div class="row-title">${escapeHtml(diagram.title)}</div><div class="row-sub">${escapeHtml(diagram.type || 'diagram')} · ${formatDate(diagram.createdAt)}</div></div>
                <div class="row-actions">
                  <button class="icon-btn" data-view="${diagram._id}" title="View">${icon('eye', 14)}</button>
                  <button class="icon-btn" data-del="${diagram._id}" title="Delete">${icon('trash', 14)}</button>
                </div>
              </div>`
            )
            .join('') || '<p class="muted small">No diagrams yet.</p>'}
        </div>
      </div>
    </div>`;

  page.querySelector('[data-generate]').addEventListener('click', async (event) => {
    const topic = page.querySelector('[data-topic]').value.trim();
    if (topic.length < 2) return toast('Enter a topic.', 'error');
    const button = event.currentTarget;
    setBusy(button, true, 'Drawing…');
    try {
      const { diagram } = await api.post('/api/ai/diagram', {
        topic,
        type: page.querySelector('[data-type]').value,
        instructions: page.querySelector('[data-instructions]').value.trim(),
        language: page.querySelector('[data-language]').value
      });
      toast('Diagram generated.', 'success');
      await loadDiagrams();
      render();
      diagramModal(diagram);
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error', 6000);
    }
  });
  page.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => {
      const diagram = state.diagrams.find((item) => item._id === button.dataset.view);
      if (diagram) diagramModal(diagram);
    });
  });
  page.querySelectorAll('[data-del]').forEach((button) => {
    button.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Delete diagram?', message: 'This diagram will be removed.', confirmText: 'Delete' });
      if (!ok) return;
      try {
        await api.del(`/api/ai/diagrams/${button.dataset.del}`);
        toast('Deleted.', 'success');
        loadDiagrams().then(render);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  });
};

const loadDiagrams = async () => {
  const data = await api.get('/api/ai/diagrams');
  state.diagrams = data.diagrams || [];
};

const load = async () => {
  try {
    await loadDiagrams();
    render();
  } catch (error) {
    page.innerHTML = `<div class="card"><p class="muted">${escapeHtml(error.message)}</p></div>`;
  }
};

load();
