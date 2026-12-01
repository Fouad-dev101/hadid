// CSV restore, tested with a real export. Usage: node tests/import_test.js [path-to-csv]
const fs = require('fs'), path = require('path'), assert = require('assert');
const initSqlJs = require(path.resolve(__dirname, '../mobile/node_modules/sql.js'));
const { createStore } = require('../mobile/src/store.js');
const HI = require('../web/js/csvimport.js'), HS = require('../web/js/stats.js');
const csvPath = process.argv[2] || path.join(__dirname, 'fixtures', 'sample-export.csv');

(async () => {
  const text = fs.readFileSync(csvPath, 'utf8');
  const SQL = await initSqlJs(); const st = createStore({ SQL }); await st.ready;
  const boot = await st.handle('GET', '/bootstrap');
  const ctx = () => ({ exercises: boot.exercises, existing: [], templates: boot.templates });

  const p = HI.plan(text, ctx());
  console.log('plan:', JSON.stringify(p.summary), '| new exercises:', p.newExercises.length, '| workouts to rebuild:', p.templates.map(t => t.name).join(', '));
  assert(p.summary.sessions > 0 && p.summary.sets > 0);

  // create exercises, then import in one request
  const ids = new Map(boot.exercises.map(e => [HI.norm(e.name), e.id]));
  for (const e of p.newExercises) { const r = await st.handle('POST', '/exercises', { id: 0, name: e.name, muscle: e.muscle, equipment: e.equipment, rest_sec: 90 }); ids.set(HI.norm(e.name), r.id); }
  const res = await st.handle('POST', '/import', { activities: HI.payload(p, ids) });
  assert.strictEqual(res.imported, p.summary.sessions);
  for (const t of p.templates) await st.handle('POST', '/templates', { id: 0, name: t.name, items: t.exNames.map(n => ids.get(HI.norm(n))) });

  // everything arrived
  const acts = await st.handle('GET', '/activities');
  const rowsInCsv = HI.parseCSV(text).slice(1).filter(r => r.some(c => c.trim()));
  const setRows = rowsInCsv.filter(r => (r[9] || '').trim() !== '').length;
  assert.strictEqual(acts.reduce((t, a) => t + a.sets.length, 0), setRows, 'every set row became a set');
  assert.strictEqual(acts.length, p.summary.sessions);
  const days = new Set(acts.map(a => a.day)).size; assert.strictEqual(days, p.summary.days);
  console.log(`imported ${acts.length} sessions on ${days} days with ${setRows} sets: ok`);

  // totals survive: compare minutes and volume with the raw CSV
  const csvVol = rowsInCsv.filter(r => (r[9] || '').trim() && r[14] !== 'warm').reduce((t, r) => t + Math.round(parseFloat(r[11]) * 10) * (parseInt(r[12], 10) || 0), 0);
  assert.strictEqual(HS.summarize(acts).volume10, csvVol, 'total lifted weight matches the CSV'); console.log('total volume matches:', Math.round(csvVol / 10).toLocaleString('en-US'), 'kg');

  // importing the same file again adds nothing
  const again = HI.plan(text, { exercises: (await st.handle('GET', '/bootstrap')).exercises, existing: acts, templates: (await st.handle('GET', '/bootstrap')).templates });
  assert.strictEqual(again.summary.sessions, 0); assert.strictEqual(again.skipped, p.total); console.log('second import skips all', again.skipped, 'sessions: ok');

  // PRs were rebuilt once at the end
  const prs = await st.handle('GET', '/prs'); console.log('PR wall entries:', prs.wall.length, '| PR events:', prs.events.length);

  // a CSV exported by the new version round-trips with the box score and drills intact
  await st.handle('POST', '/activities', { day: '2026-11-28', kind: 'basketball', subtype: 'game', duration_min: 40, rpe: 8, bball: { result: 'W', team_score: 70, opp_score: 60, opponent: 'Hilal', pts: 14, fgm: 5, fga: 11, tpm: 1, tpa: 4, ftm: 3, fta: 4, ast: 3, dreb: 5 }, review: { rating: 4, good: 'Good D', mistakes: 'Rushed, "quoted"', tips: 'Talk more,\nloudly' } });
  await st.handle('POST', '/activities', { day: '2026-11-28', kind: 'mobility', subtype: 'Rehab', duration_min: 20, rpe: 3, items: [{ name: 'Glute bridge', sets: 3, reps: 12 }, { name: 'Copenhagen plank', sets: 3, secs: 30, note: 'slow' }] });
  const csv2 = st.exportCSV(); const st2 = createStore({ SQL }); await st2.ready; const b2 = await st2.handle('GET', '/bootstrap');
  const p2 = HI.plan(csv2, { exercises: b2.exercises, existing: [], templates: b2.templates });
  const ids2 = new Map(b2.exercises.map(e => [HI.norm(e.name), e.id]));
  for (const e of p2.newExercises) ids2.set(HI.norm(e.name), (await st2.handle('POST', '/exercises', { id: 0, ...e, rest_sec: 90 })).id);
  await st2.handle('POST', '/import', { activities: HI.payload(p2, ids2) });
  const a2 = await st2.handle('GET', '/activities'); const game = a2.find(a => a.subtype === 'game'), mob = a2.find(a => a.kind === 'mobility' && a.subtype === 'Rehab');
  assert.strictEqual(game.bball.fgm, 5); assert.strictEqual(game.bball.opponent, 'Hilal'); assert.strictEqual(game.review.tips, 'Talk more,\nloudly'); assert.strictEqual(game.review.mistakes, 'Rushed, "quoted"');
  assert.strictEqual(mob.items.length, 2); assert.strictEqual(mob.items[1].secs, 30); assert.strictEqual(mob.items[1].note, 'slow');
  assert.strictEqual(a2.length, acts.length + 2); console.log('new-format CSV round trip (box score, review, drills, quotes): ok');
  console.log('\nIMPORT TESTS OK');
})().catch(e => { console.error('IMPORT TEST FAIL:', e.message); console.error(String(e.stack).split('\n').slice(1, 4).join('\n')); process.exit(1); });
