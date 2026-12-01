'use strict';
/* Pure aggregation helpers for the dashboard and Stats screen. No DOM, no network: they take the activities
   returned by GET /activities and return numbers. (Unit-tested in tests/stats_test.js.) */
(function (root) {
  const KINDS = ['lift', 'basketball', 'run', 'mobility', 'other'];
  const utc = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const ymd = t => { const d = new Date(t); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
  const addDays = (s, n) => ymd(utc(s) + n * 86400000);
  const monday = s => { const dow = (new Date(utc(s)).getUTCDay() + 6) % 7; return addDays(s, -dow); };
  const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
  const real = acts => acts.filter(a => a.kind !== 'rest');
  const workSets = a => (a.sets || []).filter(s => s.kind !== 'warm' && s.reps > 0);
  const volume10 = a => sum(workSets(a), s => (s.w10 || 0) * s.reps);          // tenths of kg x reps
  const pct = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);

  function summarize(acts) {
    const r = real(acts), lifts = r.filter(a => a.kind === 'lift');
    return {
      sessions: r.length, days: new Set(r.map(a => a.day)).size,
      minutes: sum(r, a => a.duration_min || 0), load: sum(r, a => (a.duration_min || 0) * (a.rpe || 0)),
      avgRpe: r.length ? Math.round((sum(r, a => a.rpe || 0) / r.length) * 10) / 10 : 0,
      volume10: sum(lifts, volume10), sets: sum(lifts, a => workSets(a).length), reps: sum(lifts, a => sum(workSets(a), s => s.reps)),
      km: Math.round(sum(r.filter(a => a.kind === 'run'), a => a.dist_m || 0) / 10) / 100,
    };
  }
  function byKind(acts) {
    const out = {};
    for (const k of KINDS) { const list = acts.filter(a => a.kind === k); if (list.length) out[k] = summarize(list); }
    return out;
  }
  // [{start, label, acts, total, by}] for n weeks ending with the week that starts on endStart
  function weekly(acts, endStart, n) {
    return Array.from({ length: n }, (_, i) => {
      const start = addDays(endStart, -7 * (n - 1 - i)), end = addDays(start, 6);
      const list = acts.filter(a => a.day >= start && a.day <= end);
      return { start, acts: list, total: summarize(list), by: byKind(list) };
    });
  }
  const delta = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : (cur > 0 ? null : 0)); // null = "new"

  // per-exercise comparison of two weeks (this week vs last week)
  function liftTable(acts, startA, startB) {
    const rows = new Map();
    const take = (a, which) => {
      for (const s of workSets(a)) {
        let r = rows.get(s.exercise_id);
        if (!r) { r = { id: s.exercise_id, name: s.ex_name, muscle: s.muscle, a: blank(), b: blank() }; rows.set(s.exercise_id, r); }
        const w = r[which]; w.sets++; w.reps += s.reps; w.vol10 += (s.w10 || 0) * s.reps;
        if ((s.w10 || 0) > w.top.w10 || ((s.w10 || 0) === w.top.w10 && s.reps > w.top.reps)) w.top = { w10: s.w10 || 0, reps: s.reps };
      }
    };
    const blank = () => ({ sets: 0, reps: 0, vol10: 0, top: { w10: 0, reps: 0 } });
    for (const a of acts) {
      if (a.kind !== 'lift') continue;
      if (a.day >= startA && a.day <= addDays(startA, 6)) take(a, 'a');
      else if (a.day >= startB && a.day <= addDays(startB, 6)) take(a, 'b');
    }
    return [...rows.values()].sort((x, y) => (y.a.vol10 - x.a.vol10) || (y.b.vol10 - x.b.vol10) || x.name.localeCompare(y.name));
  }
  function muscleSets(acts, start) {
    const m = {};
    for (const a of acts) if (a.kind === 'lift' && a.day >= start && a.day <= addDays(start, 6)) for (const s of workSets(a)) m[s.muscle] = (m[s.muscle] || 0) + 1;
    return m;
  }

  /* ---- basketball ---- */
  const BB = ['pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'tov', 'pf', 'minutes'];
  const calc = {
    pts: b => 2 * (b.fgm - b.tpm) + 3 * b.tpm + b.ftm,
    reb: b => (b.oreb || 0) + (b.dreb || 0),
    fgPct: b => pct(b.fgm, b.fga), tpPct: b => pct(b.tpm, b.tpa), ftPct: b => pct(b.ftm, b.fta),
    ts: b => { const d = 2 * (b.fga + 0.44 * b.fta); return d > 0 ? Math.round((b.pts / d) * 1000) / 10 : null; },
    gmsc: b => Math.round((b.pts + 0.4 * b.fgm - 0.7 * b.fga - 0.4 * (b.fta - b.ftm) + 0.7 * b.oreb + 0.3 * b.dreb + b.stl + 0.7 * b.ast + 0.7 * b.blk - 0.4 * b.pf - b.tov) * 10) / 10,
  };
  function basketball(acts) {
    const games = acts.filter(a => a.kind === 'basketball' && a.bball).sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : x.id - y.id));
    const t = Object.fromEntries(BB.map(k => [k, 0]));
    let w = 0, l = 0, gm = 0;
    for (const g of games) {
      for (const k of BB) t[k] += g.bball[k] || 0;
      if (g.bball.result === 'W') w++; else if (g.bball.result === 'L') l++;
      gm += calc.gmsc(g.bball);
    }
    const n = games.length, avg = k => (n ? Math.round((t[k] / n) * 10) / 10 : 0);
    return {
      games, n, wins: w, losses: l,
      avg: { pts: avg('pts'), reb: n ? Math.round(((t.oreb + t.dreb) / n) * 10) / 10 : 0, ast: avg('ast'), stl: avg('stl'), blk: avg('blk'), tov: avg('tov'), pf: avg('pf'), min: avg('minutes'), gmsc: n ? Math.round((gm / n) * 10) / 10 : 0 },
      fgPct: pct(t.fgm, t.fga), tpPct: pct(t.tpm, t.tpa), ftPct: pct(t.ftm, t.fta), ts: calc.ts(t), totals: t,
      best: games.reduce((b, g) => (!b || g.bball.pts > b.bball.pts ? g : b), null),
    };
  }

  /* ---- reviews ---- */
  function reviews(acts) {
    const list = acts.filter(a => a.review).sort((x, y) => (x.day < y.day ? 1 : x.day > y.day ? -1 : y.id - x.id));
    const uniq = key => { const seen = new Set(), out = []; for (const a of list) { const t = (a.review[key] || '').trim(); if (t && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push({ text: t, day: a.day }); } } return out; };
    const rated = list.filter(a => a.review.rating > 0);
    return { list, tips: uniq('tips'), mistakes: uniq('mistakes'), good: uniq('good'), avgRating: rated.length ? Math.round((sum(rated, a => a.review.rating) / rated.length) * 10) / 10 : 0, rated: rated.length };
  }

  /* ---- drills ---- */
  function drills(acts) {
    const m = new Map();
    for (const a of acts) for (const it of a.items || []) {
      const k = it.name.toLowerCase(); const r = m.get(k) || { name: it.name, times: 0, last: '' };
      r.times++; if (a.day > r.last) r.last = a.day; m.set(k, r);
    }
    return [...m.values()].sort((x, y) => y.times - x.times || (y.last > x.last ? 1 : -1));
  }

  const fmtDur = min => { min = Math.round(min || 0); const h = Math.floor(min / 60), m = min % 60; return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`; };

  const api = { KINDS, addDays, monday, summarize, byKind, weekly, delta, liftTable, muscleSets, basketball, calc, reviews, drills, volume10, workSets, fmtDur, pct };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HadidStats = api;
})(typeof window !== 'undefined' ? window : globalThis);
