// Upgrade safety: a database written by the old version (v0.1) must open in v0.2 with every log intact.
//   node tests/store_test.js
const assert = require('assert');
const initSqlJs = require('sql.js');
const { createStore, SCHEMA } = require('../src/store.js');

(async () => {
  const SQL = await initSqlJs();

  // 1) build a v0.1-style database: no v0.2 tables, old plate default, some real-looking logs
  const old = new SQL.Database();
  old.run('PRAGMA foreign_keys = ON');
  for (const s of SCHEMA) if (!/bball_stats|reviews|activity_items|idx_items_act/.test(s)) old.run(s);
  old.run(`INSERT INTO settings(k,v) VALUES('seeded','1'),('units','kg'),('theme','light'),('plates','25,20,15,10,5,2.5,1.25'),('week_goal','5'),('bar_kg','20'),('sound','1'),('rest_auto','1'),('rest_beep','1'),('nudge_hour','20'),('reduce_fx','0')`);
  old.run(`INSERT INTO exercises(name,muscle,equipment) VALUES('Lat pulldowns','back','cable'),('Pull-ups','back','bodyweight')`);
  old.run(`INSERT INTO activities(day,kind,subtype,duration_min,rpe,notes,created_at) VALUES('2026-10-01','lift','Pull',60,7,'felt good',''),('2026-10-03','basketball','pickup',120,9,'','')`);
  old.run(`INSERT INTO sets(activity_id,exercise_id,pos,w10,reps,kind) VALUES(1,1,0,700,8,'work'),(1,1,1,800,6,'work'),(1,2,2,0,8,'work')`);
  const oldBytes = old.export(); old.close();

  // 2) open it with the new code
  const saved = [];
  const st = createStore({ SQL, load: async () => oldBytes, save: async b => saved.push(b) });
  await st.ready;
  const boot = await st.handle('GET', '/bootstrap');
  assert.strictEqual(boot.settings.plates, '20,15,10,5,2.5,1.25', 'old 25 kg plate default is migrated');
  assert.strictEqual(boot.settings.theme, 'light', 'other settings untouched');
  assert.strictEqual(boot.settings.week_goal, '5');
  const acts = await st.handle('GET', '/activities');
  assert.strictEqual(acts.length, 2, 'both old activities are still there');
  const lift = acts.find(a => a.kind === 'lift');
  assert.strictEqual(lift.sets.length, 3); assert.strictEqual(lift.notes, 'felt good');
  assert.strictEqual(lift.bball, null); assert.strictEqual(lift.review, null); assert.deepStrictEqual(lift.items, []);
  console.log('v0.1 database opens with all logs intact: ok');

  // 3) a plate set the user changed on purpose is left alone
  const custom = new SQL.Database(); for (const s of SCHEMA) if (!/bball_stats|reviews|activity_items|idx_items_act/.test(s)) custom.run(s);
  custom.run(`INSERT INTO settings(k,v) VALUES('seeded','1'),('plates','20,10,5,2.5')`);
  const st2 = createStore({ SQL, load: async () => custom.export() }); await st2.ready;
  assert.strictEqual((await st2.handle('GET', '/bootstrap')).settings.plates, '20,10,5,2.5'); console.log('custom plate list kept: ok');

  // 4) new data on top of old logs, then save/reload round trip
  await st.handle('POST', '/activities', { day: '2026-10-05', kind: 'basketball', subtype: 'game', duration_min: 40, rpe: 8, bball: { result: 'W', pts: 14, fgm: 5, fga: 11, tpm: 1, tpa: 4, ftm: 3, fta: 4, ast: 3 }, review: { rating: 4, tips: 'Talk more' } });
  const back = createStore({ SQL, load: async () => saved[saved.length - 1] }); await back.ready;
  const again = await back.handle('GET', '/activities');
  assert.strictEqual(again.length, 3); const g = again.find(a => a.subtype === 'game');
  assert.strictEqual(g.bball.pts, 14); assert.strictEqual(g.points, 14, 'activities.points follows the box score'); assert.strictEqual(g.review.tips, 'Talk more');
  console.log('new data persists next to old logs: ok');

  // 5) importing an old backup file (importDB) also upgrades it
  const st3 = createStore({ SQL }); await st3.ready;
  const r = await st3.importDB(oldBytes); assert.strictEqual(r.activities, 2);
  assert.strictEqual((await st3.handle('GET', '/bootstrap')).settings.plates, '20,15,10,5,2.5,1.25');
  await st3.handle('POST', '/activities', { day: '2026-10-09', kind: 'mobility', subtype: 'Rehab', duration_min: 20, rpe: 3, items: [{ name: 'Glute bridge', sets: 3, reps: 12 }] });
  assert((await st3.handle('GET', '/activities')).find(a => a.kind === 'mobility').items.length === 1);
  console.log('restoring an old backup works: ok');

  // 6) CSV keeps the old 15 columns first and adds the new data after
  const csv = st.exportCSV().replace(/^\ufeff/, '').split('\r\n');
  assert.strictEqual(csv[0].split(',').slice(0, 15).join(','), 'day,activity,subtype,duration_min,effort_rpe,distance_km,explosive,points,notes,exercise,set_no,weight_kg,reps,set_rpe,set_kind');
  assert(/game/.test(csv.join('\n')) && /Talk more/.test(csv.join('\n'))); console.log('csv layout: ok');
  console.log('\nSTORE TESTS OK');
})().catch(e => { console.error('STORE TEST FAIL:', e.message); console.error(e.stack.split('\n').slice(1, 4).join('\n')); process.exit(1); });
