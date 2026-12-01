// v0.2 screens end to end in jsdom, no server: box score, review, rehab drills, stats, plates, CSV import.
//   node tools/build-www.js && node tests/ui_v2.js
require('fake-indexeddb/auto');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');
const www = path.resolve(__dirname, '..', 'www'), PORT = 5057, base = `http://localhost:${PORT}`;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { const p = q.url.split('?')[0]; const f = path.join(www, p === '/' ? 'index.html' : p); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); }).listen(PORT);
const errs = [], sleep = ms => new Promise(r => setTimeout(r, ms));
const csvText = fs.readFileSync(path.resolve(__dirname, '..', '..', 'tests', 'fixtures', 'sample-export.csv'), 'utf8');

async function launch(query) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errs.push('jsdomError: ' + (e.detail && e.detail.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  vc.on('error', m => errs.push('console.error: ' + m));
  const dom = await JSDOM.fromURL(base + '/' + (query || ''), { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.indexedDB = indexedDB; w.TextDecoder = TextDecoder; w.TextEncoder = TextEncoder; w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
      w.HTMLCanvasElement.prototype.getContext = () => null; w.scrollTo = () => {}; w.HadidSaveFile = async () => {}; } });
  const w = dom.window, d = w.document, $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
  const t = { w, d, $, $$, sleep,
    click: s => { const e = typeof s === 'string' ? $(s) : s; assert(e, 'missing ' + s); e.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); },
    clicks: (s, n) => { for (let i = 0; i < n; i++) t.click(s); },
    input: (s, v) => { const e = $(s); assert(e, 'missing ' + s); e.value = v; e.dispatchEvent(new w.Event('input', { bubbles: true })); },
    go: async h => { w.location.hash = h; await sleep(500); },
    text: () => $('#view').textContent.replace(/\s+/g, ' ').trim(),
    api: (m, p, b) => w.HadidLocal.handle(m, p, b) };
  await sleep(1800); return t;
}
const step = (k, d) => `[data-act=bb-step][data-k=${k}][data-d="${d}"]`;

(async () => {
  // 1) demo data: every screen, including the new ones
  let t = await launch('?demo=1');
  for (const r of ['/home', '/stats', '/log', '/log/basketball', '/log/mobility', '/log/other', '/history', '/settings', '/plates']) {
    await t.go(r); const x = t.text(); assert(!/Something went wrong/.test(x) && x.length > 40, 'render ' + r + ': ' + x.slice(0, 150)); console.log('ok   ', r);
  }
  await t.go('/home'); assert(/This week/.test(t.text()) && /lifted/.test(t.text()) && /trained/.test(t.text()), 'home shows hours and weight lifted'); assert(t.$('.timebar'), 'home time bar');
  await t.go('/stats'); const st = t.text(); for (const need of ['This week vs last week', 'Where your time goes', 'Hours per week', 'Weight lifted per week', 'Basketball', 'Training reviews', 'Rehab & mobility']) assert(st.includes(need), 'stats has "' + need + '"');
  t.click('[data-act=st-range][data-v="all"]'); await sleep(500); assert(/All time|all time/.test(t.text()), 'range switch works');
  await t.go('/history'); assert(/ pts · .* reb/.test(t.text()), 'history shows basketball box score'); assert(/drills/.test(t.text()), 'history shows drill counts');
  t.w.close();

  // 2) fresh install
  t = await launch();
  const boot = await t.api('GET', '/bootstrap'); assert.strictEqual(boot.settings.plates, '20,15,10,5,2.5,1.25', 'no 25 kg plates by default');
  await t.go('/plates'); t.input('#pl-target', '100'); await sleep(150);
  const out = t.$('#pl-out').textContent.replace(/\s+/g, ' '); assert(/2×20|2× 20/.test(out) || /20/.test(out), 'plates: ' + out.slice(0, 80)); assert(!/25/.test(t.$$('.pchip').map(x => x.textContent).join(' ')), 'plate calculator never uses a 25');
  assert(!/×\s*25/.test(out), 'no 25 kg plate in result'); console.log('plates without 25 kg: ok');

  // 3) basketball game with box score + review
  await t.go('/log/basketball'); t.click('[data-act=sub][data-v=game]'); await sleep(200);
  assert(t.$('#bb-sum'), 'box score appears for a game'); assert(!t.$('[data-bind="bb.team_score"]') === false);
  t.click('[data-act=bb-result][data-v=W]'); t.input('[data-bind="bb.team_score"]', '71'); t.input('[data-bind="bb.opp_score"]', '64'); t.input('[data-bind="bb.opponent"]', 'Hilal');
  t.clicks(step('fgm', 1), 5); t.clicks(step('fga', 1), 11); t.click(step('tpm', 1)); t.click(step('tpa', 1)); t.clicks(step('ftm', 1), 3); t.clicks(step('fta', 1), 4);
  t.clicks(step('dreb', 1), 5); t.clicks(step('ast', 1), 3); t.click(step('tov', 1));
  await sleep(100); const sum = t.$('#bb-sum').textContent.replace(/\s+/g, ' '); assert(/14\s*PTS/.test(sum), 'points are worked out from makes: ' + sum);
  // consistency rules: a made shot cannot exceed attempts; threes are part of the field goals
  t.clicks(step('tpa', -1), 3); assert.strictEqual(t.$('[data-bbv=tpm]').textContent, '0', 'lowering attempts lowers makes'); t.click(step('tpm', 1)); t.click(step('tpm', 1));
  assert.strictEqual(t.$('[data-bbv=tpa]').textContent, '2', 'making a three adds an attempt'); assert(+t.$('[data-bbv=fgm]').textContent >= 2, 'threes count as field goals'); console.log('box score rules: ok');
  t.click('[data-act=rv-rate][data-v="4"]'); t.input('[data-bind="rv.good"]', 'Good defense'); t.input('[data-bind="rv.mistakes"]', 'Rushed threes'); t.input('[data-bind="rv.tips"]', 'Breathe before free throws');
  t.click('.rpe button[data-v="9"]'); t.click('#save'); await sleep(800);
  let acts = await t.api('GET', '/activities'); let g = acts.find(a => a.subtype === 'game');
  assert(g && g.bball && g.bball.result === 'W' && g.bball.team_score === 71 && g.bball.opponent === 'Hilal' && g.bball.ast === 3 && g.bball.dreb === 5, 'box score saved: ' + JSON.stringify(g && g.bball));
  assert.strictEqual(g.bball.pts, 2 * (g.bball.fgm - g.bball.tpm) + 3 * g.bball.tpm + g.bball.ftm); assert.strictEqual(g.points, g.bball.pts);
  assert(g.review.rating === 4 && g.review.tips === 'Breathe before free throws', 'review saved'); console.log('game saved with', g.bball.pts, 'pts: ok');

  // 4) basketball practice shows last tips as reminders
  await t.go('/log/basketball'); await sleep(300);
  assert(t.$('.remind') && /Breathe before free throws/.test(t.$('.remind').textContent), 'recent tips are shown as reminders'); assert(!t.$('#bb-sum'), 'no box score for practice');
  t.click('[data-act=rv-rate][data-v="3"]'); t.input('[data-bind="rv.mistakes"]', 'Lost focus in drills'); t.click('#save'); await sleep(700);
  assert((await t.api('GET', '/activities')).some(a => a.subtype === 'practice' && a.review && a.review.mistakes === 'Lost focus in drills')); console.log('practice review + reminders: ok');

  // 5) rehab & mobility with drills
  await t.go('/log/mobility'); t.click('[data-act=sub][data-v=Rehab]'); t.click('[data-act=area][data-v=Knee]'); t.click('[data-act=area][data-v=Hip]');
  t.input('#drill-text', 'Copenhagen plank 3x30s\nGlute bridge 3x12 - slow\nFoam rolling 5min'); await sleep(100);
  assert.strictEqual(t.$$('#drill-prev .set').length, 3, 'drill preview'); t.click('[data-act=drill-add][data-v="Nordic curl"]'); assert(/Nordic curl $/.test(t.$('#drill-text').value), 'quick add appends a line');
  t.click('[data-act=felt][data-v="4"]'); t.click('#save'); await sleep(800);
  acts = await t.api('GET', '/activities'); const mob = acts.find(a => a.kind === 'mobility');
  assert(mob && mob.subtype === 'Rehab' && mob.items.length === 4 && mob.items[0].secs === 30 && mob.items[1].note === 'slow' && /^\[Knee, Hip\]/.test(mob.notes) && mob.felt === 4, 'rehab session saved: ' + JSON.stringify(mob));
  await t.go('/log/edit/' + mob.id); await sleep(300);
  assert(t.$('#drill-text').value.includes('Copenhagen plank 3x30s') && t.$$('#areas .chip.on').length === 2, 'editing restores drills and areas');
  await t.go('/history'); assert(/Knee\/Hip/.test(t.text()) && /4 drills/.test(t.text()), 'history shows rehab areas and drills'); console.log('rehab & mobility: ok');

  // 6) other + drills
  await t.go('/log/other'); t.input('#drill-text', 'Box breathing 4x60s'); t.click('#save'); await sleep(700);
  assert((await t.api('GET', '/activities')).some(a => a.kind === 'other' && a.items.length === 1)); console.log('other with drills: ok');

  // 7) stats with real numbers + home
  await t.go('/stats'); const s2 = t.text(); assert(/Sessions/.test(s2) && /Game score/.test(s2) && /Rehab/.test(s2) && /Breathe before free throws/.test(s2), 'stats show reviews and drills');
  await t.go('/home'); assert(/Rehab & mobility/.test(t.text()), 'home week list includes the new sector');

  // 8) settings: plates + import
  await t.go('/settings'); const p25 = t.$('[data-act=plate-toggle][data-p="25"]'); assert(!p25.classList.contains('on'), '25 is off'); t.click('[data-act=plate-toggle][data-p="20"]'); await sleep(500);
  assert.strictEqual((await t.api('GET', '/bootstrap')).settings.plates, '15,10,5,2.5,1.25'); t.click('[data-act=plate-toggle][data-p="20"]'); await sleep(500);
  assert.strictEqual((await t.api('GET', '/bootstrap')).settings.plates, '20,15,10,5,2.5,1.25'); console.log('plate chips: ok');
  const before = (await t.api('GET', '/activities')).length;
  const inp = t.$('#csv-file'); Object.defineProperty(inp, 'files', { value: [{ text: async () => csvText }] }); inp.dispatchEvent(new t.w.Event('change', { bubbles: true })); await sleep(700);
  assert(/Import your logs/.test(t.$('#modal').textContent) && /9<\/b> sessions|9 sessions/.test(t.$('#modal').innerHTML + t.$('#modal').textContent), 'import preview: ' + t.$('#modal').textContent.slice(0, 200));
  t.click('#imp-go'); await sleep(2000);
  const after = await t.api('GET', '/activities'); assert.strictEqual(after.length, before + 9, 'imported 9 sessions');
  assert(after.some(a => a.kind === 'mobility' && a.subtype === 'Mobility'), 'mobility entry moved to the new section'); assert((await t.api('GET', '/bootstrap')).templates.some(x => x.name === 'Upper A'), 'workouts recreated');
  await t.go('/settings'); Object.defineProperty(t.$('#csv-file'), 'files', { value: [{ text: async () => csvText }] }); t.$('#csv-file').dispatchEvent(new t.w.Event('change', { bubbles: true })); await sleep(700);
  assert(/already in the app/.test(t.$('#modal').textContent) && !t.$('#imp-go'), 'second import has nothing new'); console.log('csv import through the UI: ok');
  t.w.close();

  console.log('\nERRORS:', errs.length); errs.slice(0, 8).forEach(e => console.log(' -', e));
  console.log(errs.length ? 'UI V2 FAIL' : 'UI V2 OK'); srv.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('UI V2 FAIL:', e.message); errs.slice(0, 5).forEach(x => console.error(' -', x)); process.exit(1); });
