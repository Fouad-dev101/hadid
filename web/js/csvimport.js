'use strict';
/* Restores logs from a Hadid CSV export (any version). Pure functions: no DOM, no network.
   plan()    reads the CSV and works out what would be imported
   payload() turns the plan into the body for POST /import once exercise names have ids */
(function (root) {
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  // RFC 4180 parser: quoted fields, doubled quotes, commas and line breaks inside quotes, BOM, CRLF
  function parseCSV(text) {
    text = String(text).replace(/^\ufeff/, '');
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows;
  }

  // The CSV does not say which muscle or equipment an exercise uses, so make a sensible guess from its name.
  const MUSCLE_RULES = [
    [/rear.?delt|reverse fly|face.?pull/i, 'rear_delts'], [/shrug/i, 'traps'],
    [/leg curl|hamstring|romanian|\brdl\b|good morning/i, 'hamstrings'], [/calf/i, 'calves'],
    [/hip thrust|glute|bridge|kickback.*(glute|cable)/i, 'glutes'], [/squat|leg press|leg ext|lunge|hack|step.?up/i, 'quads'],
    [/tricep|pushdown|push down|skull|extension|extention|close grip|\bdips?\b/i, 'triceps'],
    [/lateral raise|shoulder press|overhead press|military|arnold|front raise|upright row|lateral/i, 'shoulders'],
    [/incline.*(press|fly)|upper chest/i, 'upper_chest'], [/\bpec\b|chest|bench|\bfly\b|flye|push.?up|cable cross/i, 'chest'],
    [/curl|hammer|bicep/i, 'biceps'], [/pull.?down|pulldown|pull.?up|chin.?up|row|deadlift|\blat\b|back ext/i, 'back'],
    [/plank|crunch|\babs?\b|\bcore\b|sit.?up|leg raise|wheel/i, 'core'], [/wrist|forearm|grip/i, 'forearms'],
  ];
  const guessMuscle = n => { for (const [re, m] of MUSCLE_RULES) if (re.test(n)) return m; return 'other'; };
  const guessEquip = n => /dumbbell|dumbell|\bdb\b/i.test(n) ? 'dumbbell' : /smith/i.test(n) ? 'smith'
    : /machine|pec deck|leg press|leg curl|leg ext|hack/i.test(n) ? 'machine' : /cable|rope|pulldown|pushdown|face.?pull/i.test(n) ? 'cable'
    : /pull.?up|chin.?up|push.?up|plank|\bdips?\b/i.test(n) ? 'bodyweight' : 'barbell';

  const MOBILITY_RE = /mobil|prehab|rehab|stretch|agil|plyo|foam|warm.?up|activation/i;
  const BB_COLS = ['result', 'team_score', 'opp_score', 'opponent', 'minutes_played', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'tov', 'pf'];
  const I = v => { const n = Math.round(parseFloat(v)); return Number.isFinite(n) ? n : 0; };
  const sig = a => {
    const sets = a.sets || [];
    return [a.day, a.kind, a.subtype, a.duration_min, a.rpe, a.dist_m, sets.length, sets.reduce((t, s) => t + (s.w10 || 0) * (s.reps || 0), 0), (a.items || []).length].join('|');
  };

  /* ctx = { exercises:[{id,name,aliases}], existing:[activities from GET /activities], templates:[{name}], opts:{ mobility:true, templates:true } } */
  function plan(text, ctx) {
    const opts = Object.assign({ mobility: true, templates: true }, ctx.opts || {});
    const table = parseCSV(text);
    if (!table.length) throw new Error('That file is empty.');
    const head = table[0].map(h => h.trim().toLowerCase());
    for (const need of ['day', 'activity']) if (!head.includes(need)) throw new Error('This does not look like a Hadid CSV export (no "' + need + '" column).');
    const col = n => head.indexOf(n);
    const rows = table.slice(1).filter(r => r.some(c => c.trim() !== ''));
    const get = (r, n) => { const i = col(n); return i < 0 ? '' : String(r[i] == null ? '' : r[i]).trim(); };

    const acts = []; let cur = null, lastSet = 0;
    const fresh = (r, ident) => {
      let kind = get(r, 'activity'), subtype = get(r, 'subtype');
      if (!['lift', 'run', 'basketball', 'other', 'rest', 'mobility'].includes(kind)) kind = 'other';
      const origKind = kind;
      if (opts.mobility && kind === 'other' && MOBILITY_RE.test(subtype)) kind = 'mobility';
      const a = { day: get(r, 'day'), kind, origKind, subtype, duration_min: I(get(r, 'duration_min')), rpe: I(get(r, 'effort_rpe')),
        dist_m: Math.round((parseFloat(get(r, 'distance_km')) || 0) * 1000), felt: 0, explosive: I(get(r, 'explosive')) ? 1 : 0, points: I(get(r, 'points')),
        notes: get(r, 'notes'), sets: [], items: [], bball: null, review: null, ident };
      if (BB_COLS.some(c => get(r, c) !== '')) {
        a.bball = { result: get(r, 'result'), team_score: I(get(r, 'team_score')), opp_score: I(get(r, 'opp_score')), opponent: get(r, 'opponent'), minutes: I(get(r, 'minutes_played')) };
        for (const c of ['pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'tov', 'pf']) a.bball[c] = I(get(r, c));
      }
      if (['review_rating', 'went_well', 'mistakes', 'tips'].some(c => get(r, c) !== '')) a.review = { rating: I(get(r, 'review_rating')), good: get(r, 'went_well'), mistakes: get(r, 'mistakes'), tips: get(r, 'tips') };
      acts.push(a); lastSet = 0; return a;
    };
    let ignored = 0;
    for (const r of rows) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(get(r, 'day'))) { ignored++; continue; }   // not a real date: skip the row instead of failing the import
      const ident = r.map((c, i) => (['exercise', 'set_no', 'weight_kg', 'reps', 'set_rpe', 'set_kind', 'drill', 'drill_sets', 'drill_reps', 'drill_secs', 'drill_note'].includes(head[i]) ? '' : c)).join('\u0001');
      const ex = get(r, 'exercise'), drill = get(r, 'drill'), setNo = I(get(r, 'set_no'));
      if (ex) {
        if (!cur || cur.ident !== ident || cur.items.length || (setNo && setNo <= lastSet)) cur = fresh(r, ident);
        cur.sets.push({ ex, w10: Math.round((parseFloat(get(r, 'weight_kg')) || 0) * 10), reps: I(get(r, 'reps')), rpe10: Math.round((parseFloat(get(r, 'set_rpe')) || 0) * 10),
          kind: ['warm', 'drop'].includes(get(r, 'set_kind')) ? get(r, 'set_kind') : 'work', grp: 0 });
        lastSet = setNo;
      } else if (drill) {
        if (!cur || cur.ident !== ident || cur.sets.length) cur = fresh(r, ident);
        cur.items.push({ name: drill, sets: I(get(r, 'drill_sets')), reps: I(get(r, 'drill_reps')), secs: I(get(r, 'drill_secs')), note: get(r, 'drill_note') });
      } else { fresh(r, ident); cur = null; }
    }

    // what is already in the app (so importing twice does not double everything)
    const have = new Set((ctx.existing || []).map(sig));
    const dupe = a => have.has(sig(a)) || have.has(sig({ ...a, kind: a.origKind }));
    const todo = acts.filter(a => !dupe(a));

    // exercises that the app does not know yet
    const known = new Map();
    for (const e of ctx.exercises || []) { known.set(norm(e.name), e); for (const al of String(e.aliases || '').split(',')) if (norm(al)) known.set(norm(al), e); }
    const newEx = new Map();
    for (const a of todo) for (const s of a.sets) if (!known.has(norm(s.ex)) && !newEx.has(norm(s.ex))) newEx.set(norm(s.ex), { name: s.ex.replace(/\s+/g, ' ').trim(), muscle: guessMuscle(s.ex), equipment: guessEquip(s.ex) });

    // workouts (templates) rebuilt from the latest session of each named workout
    const haveTpl = new Set((ctx.templates || []).map(t => norm(t.name)));
    const tpls = new Map();
    if (opts.templates) {
      for (const a of [...todo].sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0))) {
        if (a.kind !== 'lift' || !a.subtype || norm(a.subtype) === 'free' || haveTpl.has(norm(a.subtype)) || !a.sets.length) continue;
        const names = []; for (const s of a.sets) if (!names.some(n => norm(n) === norm(s.ex))) names.push(s.ex);
        tpls.set(norm(a.subtype), { name: a.subtype, exNames: names });
      }
    }

    const kinds = {}; for (const a of todo) kinds[a.kind] = (kinds[a.kind] || 0) + 1;
    const days = [...new Set(todo.map(a => a.day))].sort();
    return {
      activities: todo, skipped: acts.length - todo.length, total: acts.length, ignored, newExercises: [...newEx.values()], templates: [...tpls.values()],
      summary: { sessions: todo.length, days: days.length, from: days[0] || '', to: days[days.length - 1] || '', sets: todo.reduce((t, a) => t + a.sets.length, 0), kinds,
        moved: todo.filter(a => a.kind !== a.origKind).length },
    };
  }

  // idByName: normalised exercise name -> id (existing + newly created)
  function payload(p, idByName) {
    return p.activities.map(a => ({
      day: a.day, kind: a.kind, subtype: a.subtype, duration_min: a.duration_min, rpe: a.rpe, dist_m: a.dist_m, felt: a.felt, explosive: a.explosive, points: a.points, notes: a.notes,
      sets: a.sets.map(s => ({ exercise_id: idByName.get(norm(s.ex)), grp: s.grp, w10: s.w10, reps: s.reps, rpe10: s.rpe10, kind: s.kind })),
      bball: a.bball, review: a.review, items: a.items,
    }));
  }

  const api = { parseCSV, plan, payload, guessMuscle, guessEquip, norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HadidImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
