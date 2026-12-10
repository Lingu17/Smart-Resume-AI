/* Smart Resume AI front end: no framework, no innerHTML for user or model text. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const aiEnabled = document.body.dataset.aiEnabled === 'true';
  const state = { resumeText: '', report: null, tools: null, ai: null, history: [] };
  const C = window.Career;
  const HISTORY_KEY = 'resume-ai:scores';
  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ }
    },
  };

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
      state.tools = data.tools;
      state.history = [];
      renderReport(data.report);
      renderTools(data.tools);
      recordScore(data.report.score, file.name);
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
    const blob = new Blob([JSON.stringify({ report: state.report, tools: state.tools, ai: state.ai }, null, 2)], { type: 'application/json' });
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
  // Each card has its own tab group.
  document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => {
    const scope = tab.closest('section');
    scope.querySelectorAll('.tab').forEach((t) => { t.classList.toggle('active', t === tab); t.setAttribute('aria-selected', String(t === tab)); });
    scope.querySelectorAll('.panel').forEach((p) => { p.hidden = p.dataset.panel !== tab.dataset.tab; });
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

  // ---------- fix list & interview prep (offline) ----------
  function renderTools(t) {
    if (!t) return;
    const b = t.bullets;
    $('bulletCount').textContent = b.checked ? `(${b.strong}/${b.checked} strong)` : '';
    $('bulletFixes').replaceChildren(...(b.items.length
      ? b.items.slice(0, 8).map((it) => el('li', {}, el('strong', { text: it.text }), el('ul', {}, ...it.issues.map((i) => el('li', { text: i })))))
      : [el('li', { cls: 'ok', text: b.checked ? 'Every bullet starts strong and shows a result.' : 'No bullet points found. Use "-" or "•" bullets under each role.' })]));

    $('buzzList').replaceChildren(...(t.buzzwords.length
      ? t.buzzwords.map((w) => el('li', {}, el('strong', { text: `“${w.phrase}”${w.count > 1 ? ` ×${w.count}` : ''}` }), el('span', { text: w.instead })))
      : [el('li', { cls: 'ok', text: 'No clichés found. Your wording is specific.' })]));

    const tl = t.timeline;
    $('timelineSummary').textContent = tl.periods.length
      ? `${tl.periods.length} dated entr${tl.periods.length === 1 ? 'y' : 'ies'} covering ${tl.years_covered} years.`
      : 'No date ranges found. Write them like "Jan 2023 – Present".';
    const rows = [];
    tl.periods.forEach((p) => {
      const gap = tl.gaps.find((g) => g.before === p.label);
      if (gap) rows.push(el('li', { cls: 'gap', text: `${gap.months}-month gap: be ready to explain it, or add a line (course, freelance, break).` }));
      rows.push(el('li', {}, document.createTextNode(p.label), el('small', { text: `${p.from} – ${p.to} · ${p.months} months` })));
    });
    $('timeline').replaceChildren(...rows);
    $('timelineNotes').replaceChildren(...tl.warnings.map((w) => el('li', { cls: 'warn', text: w })));

    $('tailorPlan').replaceChildren(...t.tailoring.map((s) => el('li', { text: s })));
    $('tailorEmpty').hidden = t.tailoring.length > 0 || !!(state.report && state.report.job_match);
    if (state.report && state.report.job_match && !t.tailoring.length) {
      $('tailorPlan').replaceChildren(el('li', { text: 'Your resume already covers this posting well. Apply!' }));
    }

    $('questions').replaceChildren(...t.questions.map((q) => el('li', {}, el('span', { text: q.type }), document.createTextNode(q.question))));
    if (t.name && !$('emName').value) { $('emName').value = t.name; store.set(NAME_KEY, t.name); renderEmail(); }
  }
  $('copyQuestions').addEventListener('click', async (e) => {
    if (!state.tools) return;
    const text = state.tools.questions.map((q, i) => `${i + 1}. [${q.type}] ${q.question}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      e.target.textContent = 'Copied!';
      setTimeout(() => { e.target.textContent = 'Copy questions'; }, 1200);
    } catch { /* clipboard blocked */ }
  });

  // ---------- score history ----------
  function recordScore(score, file) {
    const list = C.addScore(store.get(HISTORY_KEY, []), { score, file, date: C.iso(new Date()) });
    store.set(HISTORY_KEY, list);
    const tr = C.trend(list);
    const p = $('scoreTrend');
    p.hidden = !tr;
    if (tr) {
      p.textContent = `${tr.text} · best ${tr.best}`;
      p.className = `small trend ${tr.delta > 0 ? 'up' : tr.delta < 0 ? 'down' : ''}`;
    }
  }

  // ---------- job search desk ----------
  const APPS_KEY = 'resume-ai:applications';
  const OFFERS_KEY = 'resume-ai:offers';
  let apps = store.get(APPS_KEY, []).filter((a) => a && a.id && C.STATUSES.includes(a.status));
  const saveApps = () => { store.set(APPS_KEY, apps); renderApps(); };

  $('appStatus').replaceChildren(...C.STATUSES.map((s) => { const o = el('option', { text: s }); o.value = s; return o; }));
  $('appStatus').value = 'Applied';
  $('appDate').value = C.iso(new Date());

  $('appForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const res = C.newApplication({
      company: $('appCompany').value, role: $('appRole').value, link: $('appLink').value,
      status: $('appStatus').value, date: $('appDate').value,
    });
    $('appError').textContent = res.ok ? '' : res.error;
    if (!res.ok) return;
    apps = [res.app, ...apps];
    saveApps();
    $('appCompany').value = '';
    $('appRole').value = '';
    $('appLink').value = '';
    $('appCompany').focus();
  });

  const update = (id, fn) => { apps = apps.map((a) => (a.id === id ? fn(a) : a)); saveApps(); };

  function openEmail(kind, a) {
    $('emKind').value = kind;
    $('emCompany').value = a.company;
    $('emRole').value = a.role;
    document.querySelector('#jobDesk .tab[data-tab="emails"]').click();
    renderEmail();
    $('emDetail').focus();
  }

  function renderApps() {
    const today = new Date();
    const c = C.counts(apps);
    $('appStats').textContent = apps.length
      ? `${c.total} tracked · ${c.Applied} applied · ${c.Interview} interviewing · ${c.Offer} offer${c.Offer === 1 ? '' : 's'} · ${c.responseRate}% response rate`
      : '';
    $('appsEmpty').hidden = apps.length > 0;
    $('appsCsv').hidden = !apps.length;
    $('appRows').replaceChildren(...apps.map((a) => {
      const company = a.link ? el('a', { text: a.company }) : document.createTextNode(a.company);
      if (a.link) { company.href = a.link; company.target = '_blank'; company.rel = 'noopener noreferrer'; }
      const sel = el('select');
      sel.setAttribute('aria-label', `Status for ${a.company}`);
      sel.append(...C.STATUSES.map((s) => { const o = el('option', { text: s }); o.value = s; return o; }));
      sel.value = a.status;
      sel.addEventListener('change', () => update(a.id, (x) => C.setStatus(x, sel.value)));
      const del = el('button', { cls: 'link-btn', text: 'Remove' });
      del.type = 'button';
      del.addEventListener('click', () => {
        if (!del.classList.contains('confirm')) {
          del.classList.add('confirm');
          del.textContent = 'Sure?';
          setTimeout(() => { del.classList.remove('confirm'); del.textContent = 'Remove'; }, 3000);
          return;
        }
        apps = apps.filter((x) => x.id !== a.id);
        saveApps();
      });
      const since = C.daysBetween(a.date, today);
      return el('tr', {},
        el('td', {}, company), el('td', { text: a.role }), el('td', {}, sel),
        el('td', { text: since <= 0 ? 'today' : `${since} d` }), el('td', {}, del));
    }));

    const actions = {
      follow_up: (a) => [['Write follow-up', () => openEmail('follow_up', a)], ['Done', () => update(a.id, (x) => ({ ...x, followedUp: true }))]],
      thank_you: (a) => [['Write thank-you', () => openEmail('thank_you', a)], ['Done', () => update(a.id, (x) => ({ ...x, thanked: true }))]],
      apply: (a) => [['Mark applied', () => update(a.id, (x) => C.setStatus(x, 'Applied'))]],
      offer: (a) => [['Write reply', () => openEmail('accept', a)]],
    };
    $('reminders').replaceChildren(...C.reminders(apps, today).map((r) => {
      const a = apps.find((x) => x.id === r.id);
      const li = el('li', {}, el('span', { text: r.text }));
      actions[r.kind](a).forEach(([label, fn]) => {
        const btn = el('button', { cls: 'btn btn-ghost small', text: label });
        btn.type = 'button';
        btn.addEventListener('click', fn);
        li.append(btn);
      });
      return li;
    }));
  }
  $('appsCsv').addEventListener('click', () => download('job-applications.csv', C.toCSV(apps), 'text/csv'));

  // emails
  const NAME_KEY = 'resume-ai:name';
  $('emKind').replaceChildren(...Object.entries(C.KINDS).map(([k, label]) => { const o = el('option', { text: label }); o.value = k; return o; }));
  $('emName').value = store.get(NAME_KEY, '');
  function renderEmail() {
    const t = C.email($('emKind').value, {
      name: $('emName').value, company: $('emCompany').value, role: $('emRole').value,
      contact: $('emContact').value, detail: $('emDetail').value,
    });
    $('emSubject').textContent = t.subject ? `Subject: ${t.subject}` : `LinkedIn note · ${t.body.length}/300 characters`;
    $('emBody').textContent = t.body;
  }
  ['emKind', 'emName', 'emCompany', 'emRole', 'emContact', 'emDetail'].forEach((id) => $(id).addEventListener('input', renderEmail));
  $('emName').addEventListener('change', () => store.set(NAME_KEY, $('emName').value.trim()));
  $('emCopy').addEventListener('click', async (e) => {
    const subject = $('emSubject').textContent.startsWith('Subject: ') ? `${$('emSubject').textContent}\n\n` : '';
    try {
      await navigator.clipboard.writeText(subject + $('emBody').textContent);
      e.target.textContent = 'Copied!';
      setTimeout(() => { e.target.textContent = 'Copy email'; }, 1200);
    } catch { /* clipboard blocked */ }
  });

  // offers
  const OFFER_FIELDS = [['name', 'Name', 'text'], ['base', 'Base salary', 'number'], ['bonus', 'Bonus', 'number'], ['other', 'Other (stock, allowances)', 'number'],
    ['officeDays', 'Office days / week', 'number'], ['commutePerDay', 'Commute cost / day', 'number']];
  let offers = store.get(OFFERS_KEY, [{ name: 'Offer A' }, { name: 'Offer B' }]).slice(0, 2);
  const money = (n) => Math.round(n).toLocaleString('en-IN');
  $('offerInputs').replaceChildren(...offers.map((o, i) => {
    const box = el('div', { cls: 'offer' });
    OFFER_FIELDS.forEach(([key, label, type]) => {
      const input = el('input');
      input.type = type;
      if (type === 'number') { input.min = '0'; input.inputMode = 'decimal'; }
      input.value = o[key] ?? '';
      input.addEventListener('input', () => { offers[i] = { ...offers[i], [key]: input.value }; store.set(OFFERS_KEY, offers); renderOffers(); });
      box.append(el('label', { text: label }, input));
    });
    return box;
  }));
  function renderOffers() {
    const r = C.compareOffers(offers);
    $('offerRows').replaceChildren(...r.rows.map((row) => {
      const tr = el('tr', {}, el('td', { text: row.name }), el('td', { cls: 'num', text: money(row.annual) }), el('td', { cls: 'num', text: `−${money(row.commute)}` }),
        el('td', { cls: 'num', text: money(row.value) }), el('td', { cls: 'num', text: money(row.monthly) }));
      if (r.rows.length > 1 && row.name === r.best) tr.className = 'best';
      return tr;
    }));
    const other = r.rows.find((x) => x.name !== r.best);
    $('offerBest').textContent = r.rows.length > 1
      ? `${r.best} is worth ${money(other.behindBest)} more per year after commuting.`
      : 'Enter a salary for both offers to compare them.';
  }

  function download(name, text, type) {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  }

  renderApps();
  renderEmail();
  renderOffers();
})();
