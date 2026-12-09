import { mount } from '../layout.js';
import { api } from '../api.js';
import { icon, escapeHtml, toast, setBusy, emptyState, markdown } from '../ui.js';

const { page } = await mount({ title: 'Math Solver', subtitle: 'Step-by-step solutions for any problem' });

const state = { result: null, imageName: '' };

const resultHtml = (result) => `
  <div class="card">
    <div class="card-head"><div><div class="card-title">Solution</div><div class="card-sub">Each step explained clearly</div></div><span class="badge cyan">${result.steps.length} steps</span></div>
    <div class="stack-sm">
      ${result.steps
        .map(
          (step, index) => `<div class="list-row" style="align-items:flex-start">
            <div class="row-icon" style="font-weight:700">${index + 1}</div>
            <div class="row-main">
              <div class="row-title">${escapeHtml(step.title || `Step ${index + 1}`)}</div>
              <div class="row-sub">${markdown(step.explanation)}</div>
              ${step.latex ? `<pre class="mt-1" style="white-space:pre-wrap;background:rgba(176,38,255,.08);border:1px solid var(--border);padding:10px;border-radius:10px;font-size:12.5px">${escapeHtml(step.latex)}</pre>` : ''}
            </div>
          </div>`
        )
        .join('')}
    </div>
    ${(result.formulasUsed || []).length ? `<div class="mt-3"><div class="tiny" style="font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--cyan)">Formulas used</div><ul class="prose" style="margin-top:6px">${result.formulasUsed.map((formula) => `<li><code>${escapeHtml(formula)}</code></li>`).join('')}</ul></div>` : ''}
    <div class="card mt-3" style="box-shadow:none;background:var(--grad-soft)">
      <div class="tiny" style="font-weight:700;text-transform:uppercase;letter-spacing:.06em">Final answer</div>
      <div style="font-size:18px;font-weight:650;margin-top:6px">${escapeHtml(result.finalAnswer)}</div>
      ${result.latexAnswer ? `<pre class="mt-1" style="white-space:pre-wrap;font-size:12.5px">${escapeHtml(result.latexAnswer)}</pre>` : ''}
    </div>
  </div>`;

const render = () => {
  page.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-title">Math Solver</div>
        <div class="page-subtitle">Type a problem or upload a photo of it</div>
      </div>
    </div>

    <div class="grid page-section" style="grid-template-columns:1fr 1fr;align-items:start">
      <div class="card">
        <div class="card-head"><div><div class="card-title">Your problem</div><div class="card-sub">Algebra, calculus, trigonometry and more</div></div></div>
        <div class="field"><label class="label">Problem statement <span class="req">*</span></label><textarea class="textarea" data-problem placeholder="e.g. Solve 2x^2 - 5x + 3 = 0 and explain each step" style="min-height:130px"></textarea></div>
        <div class="field"><label class="label">Or upload an image <span class="muted tiny">(optional)</span></label><input class="input" type="file" accept="image/*" data-image /><div class="hint" data-image-name></div></div>
        <div class="field"><label class="label">Explanation language</label><select class="select" data-language><option value="en">English</option><option value="ml">Malayalam</option></select></div>
        <button class="btn wide" data-solve>${icon('sparkles')} Solve with AI</button>
        <p class="hint mt-2">You can solve with text, an image, or both. LaTeX is shown as plain text for now.</p>
      </div>
      <div data-result>${state.result ? resultHtml(state.result) : `<div class="card">${emptyState({ iconName: 'math-solver', title: 'Ready to solve', text: 'Enter a problem and the AI will break it down step by step.' })}</div>`}</div>
    </div>`;

  page.querySelector('[data-image]').addEventListener('change', (event) => {
    const file = event.target.files[0];
    page.querySelector('[data-image-name]').textContent = file ? `Selected: ${file.name}` : '';
  });

  page.querySelector('[data-solve]').addEventListener('click', async (event) => {
    const problem = page.querySelector('[data-problem]').value.trim();
    const image = page.querySelector('[data-image]').files[0];
    if (!problem && !image) return toast('Enter a problem or upload an image.', 'error');
    const form = new FormData();
    form.append('problem', problem);
    form.append('language', page.querySelector('[data-language]').value);
    if (image) form.append('image', image);
    const button = event.currentTarget;
    setBusy(button, true, 'Solving…');
    try {
      const { result } = await api.upload('/api/ai/math', form);
      state.result = result;
      render();
      page.querySelector('[data-result]').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      setBusy(button, false);
      toast(error.message, 'error', 6000);
    }
  });
};

render();
