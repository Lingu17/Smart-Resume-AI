const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../static/career.js');

const today = new Date(2026, 11, 10);

test('applications are validated and status changes are logged', () => {
  assert.equal(C.newApplication({ company: ' ', role: 'Dev' }, today).ok, false);
  const { app } = C.newApplication({ company: 'Acme', role: 'Backend Engineer', link: 'javascript:alert(1)', status: 'Nope' }, today, 'a1');
  assert.equal(app.status, 'Applied');
  assert.equal(app.date, '2026-12-10');
  assert.equal(app.link, '');
  const moved = C.setStatus(app, 'Interview', new Date(2026, 11, 14));
  assert.deepEqual(moved.history.map((h) => h.status), ['Applied', 'Interview']);
  assert.equal(moved.date, '2026-12-14');
  assert.equal(C.setStatus(moved, 'Interview'), moved);
});

test('counts and response rate', () => {
  const mk = (status, id) => C.newApplication({ company: id, role: 'R', status }, today, id).app;
  const list = [mk('Saved', 'a'), mk('Applied', 'b'), mk('Applied', 'c'), C.setStatus(mk('Interview', 'd'), 'Rejected', today), mk('Offer', 'e')];
  const c = C.counts(list);
  assert.equal(c.total, 5);
  assert.equal(c.Applied, 2);
  assert.equal(c.responseRate, 50); // d (interviewed) and e (offer) out of 4 sent
});

test('reminders: follow-ups, thank-you notes, stale saves and offers', () => {
  const at = (status, date, id, extra = {}) => ({ ...C.newApplication({ company: id, role: 'R', status, date }, today, id).app, ...extra });
  const list = [
    at('Applied', '2026-12-01', 'Old'),
    at('Applied', '2026-12-08', 'Fresh'),
    at('Applied', '2026-11-20', 'Done', { followedUp: true }),
    at('Interview', '2026-12-09', 'Talked'),
    at('Saved', '2026-12-01', 'Wish'),
    at('Offer', '2026-12-08', 'Win'),
  ];
  const r = C.reminders(list, today);
  assert.deepEqual(r.map((x) => x.kind), ['thank_you', 'offer', 'follow_up', 'apply']);
  assert.match(r[2].text, /Follow up with Old: applied 9 days ago/);
});

test('CSV export escapes quotes and neutralises formulas', () => {
  const { app } = C.newApplication({ company: '=HYPERLINK("x")', role: 'Dev, "Senior"', notes: 'ok' }, today, 'x');
  const csv = C.toCSV([app]);
  assert.equal(csv.split('\n')[1], `"'=HYPERLINK(""x"")","Dev, ""Senior""",Applied,2026-12-10,,ok`);
});

test('email templates fill in details and keep LinkedIn notes under 300 characters', () => {
  const f = { name: 'Priya Sharma', company: 'Acme', role: 'Backend Engineer', contact: 'Ravi', detail: 'the payments platform' };
  const t = C.email('thank_you', f);
  assert.equal(t.subject, 'Thank you – Backend Engineer interview');
  assert.match(t.body, /^Hi Ravi,/);
  assert.match(t.body, /I enjoyed the payments platform/);
  assert.match(t.body, /Priya Sharma$/);
  assert.match(C.email('follow_up', {}).body, /\[Role\] position at \[Company\]/);
  const long = C.email('connect', { ...f, detail: 'x'.repeat(160), contact: 'y'.repeat(60) });
  assert.ok(long.body.length <= 300);
  Object.keys(C.KINDS).forEach((k) => assert.ok(C.email(k, f).body.length > 50, k));
});

test('offer comparison counts commute cost', () => {
  const r = C.compareOffers([
    { name: 'A', base: 1200000, bonus: 100000, officeDays: 5, commutePerDay: 300 },
    { name: 'B', base: 1200000, bonus: 50000, other: 20000, officeDays: 1, commutePerDay: 300 },
    { name: 'Empty' },
  ]);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].commute, 5 * 300 * 46);
  assert.equal(r.best, 'B');
  assert.equal(r.rows[0].behindBest, (1270000 - 13800) - (1300000 - 69000));
  assert.deepEqual(C.compareOffers([]), { rows: [], best: null });
});

test('score history keeps ten and reports the trend', () => {
  let h = [];
  for (let i = 0; i < 12; i++) h = C.addScore(h, { score: 60 + i, file: `v${i}.pdf`, date: '2026-12-10' });
  assert.equal(h.length, 10);
  assert.equal(h[0].file, 'v11.pdf');
  assert.equal(C.trend(h).text, '+1 since last upload (70)');
  assert.equal(C.trend([h[0]]), null);
  assert.equal(C.addScore([], { score: 140 })[0].score, 100);
});
