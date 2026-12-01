'use strict';
/* Log-form pieces added in v0.2: the basketball box score + session review, and the drill list used by
   Rehab & mobility (and "Other"). logForm() in app.js calls these while rendering. */

/* ---------- basketball: box score ---------- */
const emptyBB = () => ({ result: '', team_score: '', opp_score: '', opponent: '', fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0 });
const emptyRV = () => ({ rating: 0, good: '', mistakes: '', tips: '' });
const BB_STATS = ['fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'tov', 'pf'];
const isGameLike = d => d.subtype === 'game' || d.subtype === 'pickup';
const bbHasData = b => !!(b.result || b.opponent || b.team_score !== '' || b.opp_score !== '' || BB_STATS.some(k => b[k] > 0));
function bbFromActivity(a) {
  const e = emptyBB(), b = a.bball; if (!b) return e;
  e.result = b.result || ''; e.opponent = b.opponent || '';
  e.team_score = b.team_score || b.opp_score ? String(b.team_score) : ''; e.opp_score = b.team_score || b.opp_score ? String(b.opp_score) : '';
  for (const k of BB_STATS) e[k] = b[k] || 0;
  return e;
}
const rvFromActivity = a => (a.review ? { rating: a.review.rating || 0, good: a.review.good || '', mistakes: a.review.mistakes || '', tips: a.review.tips || '' } : emptyRV());
function bbPayload(d) {
  const b = d.bb; if (!isGameLike(d) || !bbHasData(b)) return null;
  const pts = HadidStats.calc.pts(b), o = { result: b.result, team_score: parseInt(b.team_score, 10) || 0, opp_score: parseInt(b.opp_score, 10) || 0, opponent: (b.opponent || '').trim(), minutes: parseInt(d.duration, 10) || 0, pts };
  for (const k of BB_STATS) o[k] = b[k] || 0;
  return o;
}
function rvPayload(d) { const r = d.rv; return r.rating || (r.good + r.mistakes + r.tips).trim() ? { rating: r.rating, good: r.good, mistakes: r.mistakes, tips: r.tips } : null; }

// keep the box score consistent: made <= attempted, and threes are part of the field goals
function fixBB(b, changed) {
  const pairs = [['fgm', 'fga'], ['tpm', 'tpa'], ['ftm', 'fta']];
  for (const [m, a] of pairs) if (b[m] > b[a]) { if (changed === a) b[m] = b[a]; else b[a] = b[m]; }
  if (b.fgm < b.tpm) b.fgm = b.tpm;
  if (b.fga < b.tpa) b.fga = b.tpa;
  for (const [m, a] of pairs) if (b[m] > b[a]) b[a] = b[m];
}
const stepBtn = (k, n) => H`<button class="icon" data-act="bb-step" data-k="${k}" data-d="${n}" aria-label="${n > 0 ? 'More' : 'Less'}">${n > 0 ? '+' : '−'}</button>`;
const shootRow = (label, mk, ak) => H`<div class="shootrow"><span class="lbl">${label}</span>
  <div class="ctr2">${stepBtn(mk, -1)}<b data-bbv="${mk}">0</b>${stepBtn(mk, 1)}</div><i>of</i>
  <div class="ctr2">${stepBtn(ak, -1)}<b data-bbv="${ak}">0</b>${stepBtn(ak, 1)}</div><em data-bbp="${mk}">–</em></div>`;
const counter = (k, label) => H`<div class="ctr"><span>${label}</span><div class="ctr2">${stepBtn(k, -1)}<b data-bbv="${k}">0</b>${stepBtn(k, 1)}</div></div>`;

function bbBox(d) {
  if (!isGameLike(d)) return H`<p class="muted small bb-hint">Box score is for games and pickup. For practice, review the session below.</p>`;
  return H`<section class="card inner bb"><h2>Box score</h2>
    <div class="grid2"><div class="field"><label>Result</label><div class="chips" id="bb-result">${['W', 'L'].map(r => H`<button class="chip ${d.bb.result === r ? 'on' : ''}" data-act="bb-result" data-v="${r}">${r === 'W' ? 'Win' : 'Loss'}</button>`)}</div></div>
      <div class="field"><label>Score <em>you – them</em></label><div class="stepper"><input type="number" min="0" inputmode="numeric" data-bind="bb.team_score" value="${d.bb.team_score}" placeholder="0"><span>–</span><input type="number" min="0" inputmode="numeric" data-bind="bb.opp_score" value="${d.bb.opp_score}" placeholder="0"></div></div></div>
    <div class="field"><label>Against <em>optional</em></label><input type="text" data-bind="bb.opponent" value="${d.bb.opponent}" placeholder="Team name"></div>
    <div class="shoot"><div class="shoothead"><span></span><span>Made</span><span></span><span>Attempts</span><span>%</span></div>
      ${shootRow('FG', 'fgm', 'fga')}${shootRow('3PT', 'tpm', 'tpa')}${shootRow('FT', 'ftm', 'fta')}</div>
    <div class="ctrs">${[['oreb', 'Off reb'], ['dreb', 'Def reb'], ['ast', 'Assists'], ['stl', 'Steals'], ['blk', 'Blocks'], ['tov', 'Turnovers'], ['pf', 'Fouls']].map(([k, l]) => counter(k, l))}</div>
    <div class="bb-sum" id="bb-sum"></div></section>`;
}
function refreshBB() {
  const d = S.draft; if (!d || d.kind !== 'basketball' || !$('#bb-sum')) return;
  const b = d.bb, C = HadidStats.calc, pts = C.pts(b), full = { ...b, pts };
  $$('[data-bbv]').forEach(el => { el.textContent = b[el.dataset.bbv]; });
  const pc = (m, a) => { const v = HadidStats.pct(b[m], b[a]); return v === null ? '–' : v + '%'; };
  $$('[data-bbp]').forEach(el => { const m = el.dataset.bbp, a = { fgm: 'fga', tpm: 'tpa', ftm: 'fta' }[m]; el.textContent = pc(m, a); });
  const ts = C.ts(full), shown = (v, suf) => (v === null ? '–' : v + (suf || ''));
  $('#bb-sum').innerHTML = `<span><b>${pts}</b>PTS</span><span><b>${C.reb(b)}</b>REB</span><span><b>${b.ast}</b>AST</span><span><b>${shown(ts, '%')}</b>TS%</span><span><b>${C.gmsc(full)}</b>Game score</span>`;
  const h = $('#savehint'); if (h) h.textContent = bbHasData(b) ? `${pts} pts · ${C.reb(b)} reb · ${b.ast} ast` : '';
}
A['bb-step'] = el => { const b = S.draft.bb, k = el.dataset.k; b[k] = Math.max(0, (b[k] || 0) + +el.dataset.d); fixBB(b, k); refreshBB(); sfx.tick(); };
A['bb-result'] = el => { const b = S.draft.bb; b.result = b.result === el.dataset.v ? '' : el.dataset.v; $$('#bb-result .chip').forEach(c => c.classList.toggle('on', c.dataset.v === b.result)); };

/* ---------- basketball: how was the session ---------- */
const RATING_WORD = ['Poor', 'Meh', 'Ok', 'Good', 'Great'];
function reviewBlock(d) {
  const rem = S.bbRem, has = rem && (rem.tips.length || rem.mistakes.length);
  return H`<section class="card inner rv"><h2>${d.subtype === 'practice' ? 'How was the training?' : 'How did you play?'}</h2>
    <div class="chips" id="rv-rating">${RATING_WORD.map((x, i) => H`<button class="chip ${d.rv.rating === i + 1 ? 'on' : ''}" data-act="rv-rate" data-v="${i + 1}">${x}</button>`)}</div>
    ${has ? H`<div class="remind"><b>Remember from recent sessions</b>
      ${rem.tips.slice(0, 3).map(t => H`<p class="tip">✓ ${t.text}<em>${relDay(t.day)}</em></p>`)}
      ${rem.mistakes.slice(0, 2).map(t => H`<p class="mist">⚠ Watch: ${t.text}<em>${relDay(t.day)}</em></p>`)}</div>` : ''}
    <div class="field"><label>What went well</label><textarea rows="2" data-bind="rv.good" placeholder="Shot felt smooth, good energy on defense…">${d.rv.good}</textarea></div>
    <div class="field"><label>Mistakes I made</label><textarea rows="2" data-bind="rv.mistakes" placeholder="Rushed threes, lost my man off the ball…">${d.rv.mistakes}</textarea></div>
    <div class="field"><label>Tips to do more often</label><textarea rows="2" data-bind="rv.tips" placeholder="Talk more on defense, breathe before free throws…">${d.rv.tips}</textarea></div></section>`;
}
A['rv-rate'] = el => { const r = S.draft.rv, v = +el.dataset.v; r.rating = r.rating === v ? 0 : v; $$('#rv-rating .chip').forEach(c => c.classList.toggle('on', +c.dataset.v === r.rating)); sfx.tick(); };

/* ---------- Rehab & mobility, agility, "Other": drills ---------- */
const drillNames = d => (d.drillGroup === 'Recent' ? (S.recentDrills || []).map(x => x.name) : HadidDrills.PRESETS[d.drillGroup] || []);
function drillGroupOf(d) { return d.drillGroup || ((S.recentDrills || []).length && !d.id ? 'Recent' : HadidDrills.presetGroupFor(d.subtype)); }
function drillsBlock(d) {
  d.drillGroup = drillGroupOf(d);
  const groups = [...((S.recentDrills || []).length ? ['Recent'] : []), ...Object.keys(HadidDrills.PRESETS)];
  return H`<div class="field"><label>Drills <em>one per line, like  Copenhagen plank 3x30s  or  Glute bridge 3x12</em></label>
    <textarea id="drill-text" rows="6" data-bind="itemsText" spellcheck="false" placeholder="Hip 90/90 2x45s&#10;Glute bridge 3x12&#10;Foam rolling 5min">${d.itemsText}</textarea>
    <div class="chips small" id="drill-groups">${groups.map(g => H`<button class="chip ${g === d.drillGroup ? 'on' : ''}" data-act="drill-group" data-v="${g}">${g}</button>`)}</div>
    <div class="chips small" id="drill-chips">${drillNames(d).map(n => H`<button class="chip" data-act="drill-add" data-v="${n}">+ ${n}</button>`)}</div>
    <div class="drill-prev" id="drill-prev"></div></div>`;
}
function refreshDrills() {
  const t = $('#drill-text'), box = $('#drill-prev'); if (!t || !box) return;
  const items = HadidDrills.parse(t.value);
  box.innerHTML = items.map(it => `<span class="set">${esc(it.name)}${HadidDrills.describe(it) ? `<i>·</i>${esc(HadidDrills.describe(it))}` : ''}${it.note ? `<sub>${esc(it.note)}</sub>` : ''}</span>`).join('');
  const h = $('#savehint'); if (h && S.draft && S.draft.kind !== 'basketball' && S.draft.kind !== 'lift') h.textContent = items.length ? `${items.length} drill${items.length === 1 ? '' : 's'}` : '';
}
function redrawDrillChips() {
  const d = S.draft, c = $('#drill-chips'); if (!c) return;
  $$('#drill-groups .chip').forEach(b => b.classList.toggle('on', b.dataset.v === d.drillGroup));
  c.innerHTML = drillNames(d).map(n => `<button class="chip" data-act="drill-add" data-v="${esc(n)}">+ ${esc(n)}</button>`).join('');
}
A['drill-group'] = el => { S.draft.drillGroup = el.dataset.v; redrawDrillChips(); };
A['drill-add'] = el => {
  const t = $('#drill-text'); if (!t) return;
  const cur = t.value.replace(/\s+$/, ''); t.value = (cur ? cur + '\n' : '') + el.dataset.v + ' ';
  S.draft.itemsText = t.value; t.focus(); t.setSelectionRange(t.value.length, t.value.length); refreshDrills(); sfx.tick();
};
A.area = el => {
  const d = S.draft, a = el.dataset.v; d.areas = d.areas.includes(a) ? d.areas.filter(x => x !== a) : [...d.areas, a]; el.classList.toggle('on', d.areas.includes(a));
};
// changing the session type also changes which drills are suggested / whether the box score shows
const subtypeBase = A.sub;
A.sub = el => {
  subtypeBase(el); const d = S.draft;
  if (d.kind === 'basketball') { $('#bb-wrap').innerHTML = bbBox(d).s; $('#rv-wrap').innerHTML = reviewBlock(d).s; refreshBB(); const l = $('#dur-label'); if (l) l.textContent = d.subtype === 'practice' ? 'Duration' : 'Minutes played'; }
  if (d.kind === 'mobility') { d.drillGroup = ''; d.drillGroup = drillGroupOf({ ...d, id: 1 }); redrawDrillChips(); }
};
