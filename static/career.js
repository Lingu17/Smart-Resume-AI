/*
 * Smart Resume AI — job search desk (pure functions, no DOM).
 * Browser global window.Career; CommonJS module for node --test.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Career = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STATUSES = ['Saved', 'Applied', 'Interview', 'Offer', 'Rejected'];
  const DAY = 86400000;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const daysBetween = (fromISO, today) => {
    const [y, m, d] = String(fromISO).split('-').map(Number);
    return Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(y, m - 1, d)) / DAY);
  };
  const clean = (v, max = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

  // ------------------------------------------------------------ application tracker
  function newApplication(fields, today = new Date(), id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`) {
    const company = clean(fields.company, 80);
    const role = clean(fields.role, 80);
    if (!company || !role) return { ok: false, error: 'Company and role are required.' };
    const status = STATUSES.includes(fields.status) ? fields.status : 'Applied';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(fields.date || '') ? fields.date : iso(today);
    const link = /^https?:\/\//i.test(fields.link || '') ? clean(fields.link, 300) : '';
    return {
      ok: true,
      app: { id, company, role, link, notes: clean(fields.notes, 500), status, date, history: [{ status, date }], followedUp: false, thanked: false },
    };
  }

  function setStatus(app, status, today = new Date()) {
    if (!STATUSES.includes(status) || status === app.status) return app;
    const date = iso(today);
    return { ...app, status, date, history: [...app.history, { status, date }], followedUp: false, thanked: false };
  }

  function counts(list) {
    const out = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    list.forEach((a) => { out[a.status] += 1; });
    const sent = list.filter((a) => a.status !== 'Saved').length;
    const heard = list.filter((a) => ['Interview', 'Offer'].includes(a.status) || a.history.some((h) => h.status === 'Interview')).length;
    return { ...out, total: list.length, responseRate: sent ? Math.round((heard / sent) * 100) : 0 };
  }

  /** What to do today, most urgent first. */
  function reminders(list, today = new Date()) {
    const out = [];
    list.forEach((a) => {
      const since = daysBetween(a.date, today);
      if (a.status === 'Saved' && since >= 3) out.push({ id: a.id, kind: 'apply', urgency: since / 2, text: `Apply to ${a.company} (${a.role}) or remove it: saved ${since} days ago.` });
      if (a.status === 'Applied' && !a.followedUp && since >= 7) out.push({ id: a.id, kind: 'follow_up', urgency: since, text: `Follow up with ${a.company}: applied ${since} days ago with no reply.` });
      if (a.status === 'Interview' && !a.thanked && since <= 2) out.push({ id: a.id, kind: 'thank_you', urgency: 100, text: `Send ${a.company} a thank-you note within 24 hours of the interview.` });
      if (a.status === 'Offer' && since >= 1) out.push({ id: a.id, kind: 'offer', urgency: 50 + since, text: `Reply to the ${a.company} offer: it has waited ${since} day${since === 1 ? '' : 's'}.` });
    });
    return out.sort((x, y) => y.urgency - x.urgency);
  }

  const csvCell = (v) => {
    const s = String(v ?? '');
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // keep spreadsheet formulas from running
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  function toCSV(list) {
    const rows = [['Company', 'Role', 'Status', 'Since', 'Link', 'Notes']];
    list.forEach((a) => rows.push([a.company, a.role, a.status, a.date, a.link, a.notes]));
    return rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
  }

  // ------------------------------------------------------------ email templates
  const KINDS = {
    follow_up: 'Follow-up after applying',
    thank_you: 'Thank-you after an interview',
    referral: 'Referral request',
    connect: 'LinkedIn connection note',
    accept: 'Accept an offer',
    decline: 'Decline an offer politely',
  };

  function email(kind, f) {
    const name = clean(f.name, 60) || '[Your name]';
    const company = clean(f.company, 60) || '[Company]';
    const role = clean(f.role, 60) || '[Role]';
    const to = clean(f.contact, 60);
    const hi = to ? `Hi ${to},` : 'Hello,';
    const detail = clean(f.detail, 160);
    const sign = `\n\nBest regards,\n${name}`;
    switch (kind) {
      case 'follow_up':
        return { subject: `Following up: ${role} application`, body: `${hi}\n\nI applied for the ${role} position at ${company} recently and wanted to follow up. I'm still very interested${detail ? `, especially in ${detail}` : ''}, and I'd be glad to share anything else that helps your review.\n\nThank you for your time.${sign}` };
      case 'thank_you':
        return { subject: `Thank you – ${role} interview`, body: `${hi}\n\nThank you for taking the time to speak with me about the ${role} role at ${company}. I enjoyed ${detail || 'learning more about the team and its plans'}, and the conversation made me even more excited about the position.\n\nPlease let me know if I can provide anything else.${sign}` };
      case 'referral':
        return { subject: `Referral for ${role} at ${company}?`, body: `${hi}\n\nI hope you're doing well. I'm applying for the ${role} opening at ${company}${detail ? ` (${detail})` : ''} and I think my background is a good fit. Would you be comfortable referring me? I can send my resume and a short summary to make it easy.\n\nNo worries at all if it isn't possible.${sign}` };
      case 'connect': {
        let body = `${hi} I'm interested in the ${role} role at ${company}${detail ? ` and ${detail}` : ''}. I'd love to connect and learn from your experience there. – ${name}`;
        if (body.length > 300) body = `${body.slice(0, 297)}...`; // LinkedIn's note limit
        return { subject: '', body };
      }
      case 'accept':
        return { subject: `Offer acceptance – ${role}`, body: `${hi}\n\nThank you for the offer for the ${role} position at ${company}. I'm happy to formally accept${detail ? `, with ${detail}` : ''}. Please let me know the next steps and any documents you need from me.\n\nI look forward to joining the team.${sign}` };
      case 'decline':
        return { subject: `${role} offer`, body: `${hi}\n\nThank you very much for the offer for the ${role} position at ${company}, and for the time the team spent with me. After careful thought I have decided to decline${detail ? ` as ${detail}` : ''}. I hope our paths cross again.${sign}` };
      default:
        return { subject: '', body: '' };
    }
  }

  // ------------------------------------------------------------ offer comparison
  const WORK_WEEKS = 46;
  function compareOffers(offers) {
    const rows = offers
      .map((o) => {
        const n = (v) => Math.max(0, Number(v) || 0);
        const annual = n(o.base) + n(o.bonus) + n(o.other);
        const commute = Math.min(7, n(o.officeDays)) * n(o.commutePerDay) * WORK_WEEKS;
        const value = annual - commute;
        return { name: clean(o.name, 40) || 'Offer', annual, commute, value, monthly: Math.round(value / 12) };
      })
      .filter((r) => r.annual > 0);
    if (!rows.length) return { rows: [], best: null };
    const best = rows.reduce((b, r) => (r.value > b.value ? r : b), rows[0]);
    rows.forEach((r) => { r.behindBest = best.value - r.value; });
    return { rows, best: best.name };
  }

  // ------------------------------------------------------------ score history
  function addScore(list, entry) {
    const item = { score: Math.max(0, Math.min(100, Math.round(entry.score))), file: clean(entry.file, 80), date: entry.date };
    return [item, ...list].slice(0, 10);
  }
  function trend(list) {
    if (list.length < 2) return null;
    const delta = list[0].score - list[1].score;
    const best = Math.max(...list.map((e) => e.score));
    return { delta, best, text: delta === 0 ? `Same as last time (${list[1].score})` : `${delta > 0 ? '+' : ''}${delta} since last upload (${list[1].score})` };
  }

  return { STATUSES, KINDS, iso, daysBetween, newApplication, setStatus, counts, reminders, toCSV, email, compareOffers, addScore, trend };
});
