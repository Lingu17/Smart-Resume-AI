/* Smart Resume AI front end: no framework, no innerHTML for user or model text. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const aiEnabled = document.body.dataset.aiEnabled === 'true';
  const state = { resumeText: '', report: null, ai: null, history: [] };

  const el = (tag, opts = {}, ...children) => {
    const node = document.createElement(tag);
    if (opts.cls) node.className = opts.cls;
    if (opts.text !== undefined) node.textContent = opts.text;
    if (opts.style) node.setAttribute('style', opts.style);
    node.append(...children);
    return node;
  };
  const chip = (t) => el('span', { cls: 'chip', text: t });
  const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  async function api(url, options) {
    const res = await fetch(url, options);
    let data = {};
    try { data = await res.json(); } catch { /* non-JSON error page */ }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  // ---------- upload ----------
  const fileInput = $('fileInput');
  const dropzone = $('dropzone');
  const setFile = (file) => {
    if (!file) return;
    const dt = new DataTransfer();
    dt.items.add(file);
    fileInput.files = dt.files;
    $('fileLabel').textContent = `${file.name} · ${(file.size / 1024).toFixed(0)} KB`;
    $('formError').textContent = '';
  };
  fileInput.addEventListener('change', () => setFile(fileInput.files[0]));
  ['dragenter', 'dragover'].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove('drag'); }));
  dropzone.addEventListener('drop', (e) => setFile(e.dataTransfer.files[0]));

  $('analyzeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = fileInput.files[0];
    if (!file) { $('formError').textContent = 'Please choose a resume file.'; return; }
    if (file.size > 5 * 1024 * 1024) { $('formError').textContent = 'The file is larger than 5 MB.'; return; }
    const form = new FormData();
    form.append('resume', file);
    form.append('job_description', $('jobDescription').value);
    form.append('use_ai', String(aiEnabled));
    $('loader').hidden = false;
    $('analyzeBtn').disabled = true;
    try {
      const data = await api('/api/analyze', { method: 'POST', body: form });
      state.resumeText = data.resume_text;
      state.report = data.report;
      state.ai = data.ai;
      state.history = [];
      renderReport(data.report);
      renderAI(data.ai, data.ai_error);
      $('results').hidden = false;
      $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      $('formError').textContent = err.message;
    } finally {
      $('loader').hidden = true;
      $('analyzeBtn').disabled = false;
    }
  });

  // ---------- report ----------
  function renderReport(r) {
    const ring = $('scoreRing');
    ring.style.setProperty('--value', r.score);
    ring.style.setProperty('--color', r.score >= 70 ? 'var(--ok)' : r.score >= 50 ? 'var(--warn)' : 'var(--bad)');
    $('scoreValue').textContent = r.score;
    $('scoreGrade').textContent = r.grade;

    $('breakdown').replaceChildren(...r.breakdown.map((b) => {
      const ratio = b.points / b.max;
      const li = el('li', { cls: ratio >= 1 ? 'full' : ratio >= 0.5 ? 'partial' : 'low' },
        el('span', { text: b.check }),
        el('span', { cls: 'pts', text: `${b.points}/${b.max}` }),
        el('span', { cls: 'bar' }, el('i', { style: `width:${Math.max(3, ratio * 100)}%` })));
      if (b.tip) li.append(el('span', { cls: 'tip', text: b.tip }));
      return li;
    }));

    const c = r.contact;
    const ticks = [
      ['Email', !!c.email], ['Phone', !!c.phone], ['LinkedIn', c.linkedin], ['GitHub', c.github],
      ...Object.entries(r.sections).map(([k, v]) => [title(k), v]),
    ];
    $('ticks').replaceChildren(...ticks.map(([label, ok]) => el('li', { cls: ok ? 'yes' : 'no', text: label })));
    const s = r.stats;
    $('stats').textContent = `${s.words} words · ${s.quantified_results} quantified results · ${s.action_verb_lines} action-verb bullets`;

    $('skillCount').textContent = `(${r.skills.length})`;
    $('skills').replaceChildren(...(r.skills.length ? r.skills.map(chip) : [el('span', { cls: 'muted', text: 'No known skills found.' })]));

    const m = r.job_match;
    $('matchCard').hidden = !m;
    if (m) {
      $('matchScore').textContent = `${m.score}%`;
      requestAnimationFrame(() => { $('matchFill').style.width = `${m.score}%`; });
      $('missingSkills').replaceChildren(...(m.missing_skills.length ? m.missing_skills.map(chip) : [el('span', { cls: 'muted', text: 'None, nice!' })]));
      $('missingKeywords').replaceChildren(...m.missing.filter((k) => !m.missing_skills.includes(k)).slice(0, 15).map(chip));
    }
  }

  function renderList(id, items) {
    $(id).replaceChildren(...items.map((t) => el('li', { text: t })));
  }

  function renderAI(ai, error) {
    $('aiBody').hidden = !ai;
    $('aiStatus').textContent = ai ? '' : (error || 'AI review is turned off on this server.');
    if (!ai) return;
    $('aiName').textContent = ai.name;
    $('aiHeadline').textContent = ai.headline ? `· ${ai.headline}` : '';
    $('aiBestRole').textContent = ai.best_job_role || '—';
    $('aiRoles').replaceChildren(...ai.job_matches.map((m) => {
      const li = el('li', {},
        el('span', { text: m.role }), el('strong', { text: `${m.match}%` }),
        el('span', { cls: 'bar' }, el('i', { style: `width:${m.match}%` })));
      if (m.reason) li.append(el('small', { text: m.reason }));
      return li;
    }));
    renderList('aiStrengths', ai.strengths);
    renderList('aiImprovements', ai.improvements);
    $('aiSummary').textContent = ai.summary_rewrite;
  }

  // ---------- export / copy ----------
  $('downloadBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ report: state.report, ai: state.ai }, null, 2)], { type: 'application/json' });
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'resume-report.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  document.addEventListener('click', async (e) => {
    const id = e.target.dataset && e.target.dataset.copy;
    if (!id) return;
    try {
      await navigator.clipboard.writeText($(id).textContent);
      const old = e.target.textContent;
      e.target.textContent = 'Copied!';
      setTimeout(() => { e.target.textContent = old; }, 1200);
    } catch { /* clipboard blocked */ }
  });

  // ---------- tabs ----------
  document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => { t.classList.toggle('active', t === tab); t.setAttribute('aria-selected', String(t === tab)); });
    document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.dataset.panel !== tab.dataset.tab; });
  }));

  // ---------- coach ----------
  const addMsg = (cls, text) => {
    const node = el('div', { cls: `msg ${cls}`, text });
    $('chatLog').append(node);
    $('chatLog').scrollTop = $('chatLog').scrollHeight;
    return node;
  };
  $('chatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = $('chatInput').value.trim();
    if (!message) return;
    $('chatInput').value = '';
    addMsg('user', message);
    const pending = addMsg('bot', '…');
    try {
      const { reply } = await api('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history: state.history, resume_text: state.resumeText }),
      });
      pending.textContent = reply;
      state.history.push({ role: 'user', content: message }, { role: 'assistant', content: reply });
    } catch (err) {
      pending.className = 'msg err';
      pending.textContent = err.message;
    }
  });

  // ---------- bullet rewriter ----------
  $('rewriteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = $('rewriteOptions');
    out.replaceChildren(el('li', { text: 'Rewriting…' }));
    try {
      const { options } = await api('/api/rewrite', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bullet: $('bulletInput').value, role: (state.ai && state.ai.best_job_role) || '' }),
      });
      out.replaceChildren(...options.map((o) => el('li', { text: o })));
    } catch (err) {
      out.replaceChildren(el('li', { cls: 'error', text: err.message }));
    }
  });

  // ---------- cover letter ----------
  $('letterForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = $('letterOut');
    out.hidden = false;
    out.textContent = 'Writing…';
    $('copyLetter').hidden = true;
    try {
      const { letter } = await api('/api/cover-letter', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resume_text: state.resumeText, job_description: $('jobDescription').value, tone: $('tone').value }),
      });
      out.textContent = letter;
      $('copyLetter').hidden = false;
    } catch (err) {
      out.textContent = err.message;
    }
  });
})();
