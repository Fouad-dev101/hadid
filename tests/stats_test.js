const assert = require('assert'); const S = require('../web/js/stats.js');
const set = (ex, name, muscle, w10, reps, kind = 'work') => ({ exercise_id: ex, ex_name: name, muscle, w10, reps, kind });
const lift = (id, day, sets, extra) => ({ id, day, kind: 'lift', subtype: 'Push', duration_min: 60, rpe: 7, dist_m: 0, sets, items: [], bball: null, review: null, ...extra });
const acts = [
  lift(1, '2026-11-23', [set(1, 'Bench', 'chest', 600, 8), set(1, 'Bench', 'chest', 600, 8), set(1, 'Bench', 'chest', 400, 10, 'warm'), set(2, 'Pull-ups', 'back', 0, 8)]),  // last week (Mon)
  lift(2, '2026-11-30', [set(1, 'Bench', 'chest', 650, 8), set(1, 'Bench', 'chest', 650, 6), set(3, 'Curl', 'biceps', 150, 10)], { duration_min: 90 }),                   // this week (Mon)
  { id: 3, day: '2026-12-01', kind: 'basketball', subtype: 'game', duration_min: 40, rpe: 9, sets: [], items: [], review: { rating: 4, good: 'D', mistakes: 'Threes', tips: 'Talk' },
    bball: { result: 'W', pts: 14, fgm: 5, fga: 11, tpm: 1, tpa: 4, ftm: 3, fta: 4, oreb: 1, dreb: 4, ast: 3, stl: 1, blk: 0, tov: 2, pf: 3, minutes: 30 } },
  { id: 4, day: '2026-11-25', kind: 'basketball', subtype: 'game', duration_min: 35, rpe: 8, sets: [], items: [], review: null,
    bball: { result: 'L', pts: 20, fgm: 8, fga: 16, tpm: 2, tpa: 5, ftm: 2, fta: 2, oreb: 2, dreb: 6, ast: 5, stl: 2, blk: 1, tov: 4, pf: 2, minutes: 33 } },
  { id: 5, day: '2026-12-02', kind: 'mobility', subtype: 'Rehab', duration_min: 25, rpe: 3, sets: [], bball: null, review: null, items: [{ name: 'Glute bridge', sets: 3, reps: 12, secs: 0 }] },
  { id: 6, day: '2026-12-03', kind: 'run', subtype: 'easy', duration_min: 30, rpe: 5, dist_m: 5000, sets: [], items: [], bball: null, review: null },
  { id: 7, day: '2026-12-04', kind: 'rest', subtype: 'Rest day', duration_min: 0, rpe: 0, sets: [], items: [], bball: null, review: null },
];
assert.strictEqual(S.monday('2026-12-02'), '2026-11-30'); assert.strictEqual(S.monday('2026-11-29'), '2026-11-23');
const wk = S.weekly(acts, '2026-11-30', 2);
assert.strictEqual(wk[1].total.sessions, 4, "rest day is not a session");
assert.strictEqual(wk[0].total.sessions, 2);
// volume: this week 65*8 + 65*6 + 15*10 = 520+390+150 = 1060 kg ; last week 60*8*2 = 960 kg (warm-up and bodyweight excluded)
assert.strictEqual(wk[1].total.volume10 / 10, 1060); assert.strictEqual(wk[0].total.volume10 / 10, 960);
assert.strictEqual(wk[1].total.minutes, 90 + 40 + 25 + 30); assert.strictEqual(S.fmtDur(wk[1].total.minutes), '3h 5m');
assert.strictEqual(wk[1].total.km, 5);
assert.strictEqual(S.delta(1060, 960), 10); assert.strictEqual(S.delta(5, 0), null); assert.strictEqual(S.delta(0, 0), 0);
const bk = S.byKind(wk[1].acts); assert.deepStrictEqual(Object.keys(bk).sort(), ['basketball', 'lift', 'mobility', 'run']);
// per-exercise comparison
const lt = S.liftTable(acts, '2026-11-30', '2026-11-23'); const bench = lt.find(r => r.name === 'Bench');
assert.strictEqual(bench.a.sets, 2); assert.strictEqual(bench.b.sets, 2); assert.strictEqual(bench.a.top.w10, 650); assert.strictEqual(bench.b.top.w10, 600); assert.strictEqual(bench.a.vol10 / 10, 910);
assert.strictEqual(lt.find(r => r.name === 'Pull-ups').a.sets, 0); assert.strictEqual(lt[0].name, 'Bench', 'sorted by this week volume');
assert.deepStrictEqual(S.muscleSets(acts, '2026-11-30'), { chest: 2, biceps: 1 });
// basketball: 2 games
const b = S.basketball(acts); assert.strictEqual(b.n, 2); assert.strictEqual(b.wins, 1); assert.strictEqual(b.losses, 1);
assert.strictEqual(b.avg.pts, 17); assert.strictEqual(b.avg.reb, 6.5); assert.strictEqual(b.avg.ast, 4); assert.strictEqual(b.fgPct, 48.1); assert.strictEqual(b.tpPct, 33.3); assert.strictEqual(b.ftPct, 83.3);
assert.strictEqual(S.calc.pts({ fgm: 5, tpm: 1, ftm: 3 }), 14, 'points from makes: 2*(5-1)+3*1+3');
assert.strictEqual(b.best.id, 4);
// reviews & drills
const rv = S.reviews(acts); assert.strictEqual(rv.tips[0].text, 'Talk'); assert.strictEqual(rv.avgRating, 4);
assert.strictEqual(S.drills(acts)[0].name, 'Glute bridge');
console.log('stats tests OK');
