// The Windows build (Go server + embedded UI) in jsdom: every screen, then log a game with a box score through the real API.
//   start a Go server in demo mode, then: node tests/desktop_smoke.js http://127.0.0.1:PORT
require('fake-indexeddb/auto');
const assert = require('assert'); const { JSDOM, VirtualConsole } = require('jsdom');
const base = process.argv[2] || 'http://127.0.0.1:47820', errs = [], sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(String(e.detail && e.detail.stack || e.message).split('\n').slice(0, 2).join(' | '))); vc.on('error', m => errs.push('console.error: ' + m));
  const dom = await JSDOM.fromURL(base + '/', { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.fetch = (u, o) => fetch(new URL(u, base), o); w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} }); w.navigator.sendBeacon = () => true; w.HTMLCanvasElement.prototype.getContext = () => null; w.scrollTo = () => {}; } });
  const w = dom.window, d = w.document, $ = s => d.querySelector(s);
  const click = s => { const e = $(s); assert(e, 'missing ' + s); e.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  const input = (s, v) => { const e = $(s); e.value = v; e.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const go = async h => { w.location.hash = h; await sleep(450); };
  await sleep(1500);
  assert(!w.HadidLocal, 'desktop build talks to the Go server, not the phone store');
  for (const r of ['/home', '/stats', '/log', '/log/lift', '/log/basketball', '/log/mobility', '/log/other', '/history', '/prs', '/plates', '/library', '/routine', '/settings']) {
    await go(r); const x = $('#view').textContent.replace(/\s+/g, ' ').trim(); assert(!/Something went wrong/.test(x) && x.length > 40, r + ': ' + x.slice(0, 120)); console.log('ok   ', r);
  }
  await go('/home'); assert(/This week/.test($('#view').textContent) && /lifted/.test($('#view').textContent));
  await go('/settings'); assert(/Plates at your gym/.test($('#view').textContent) && $('[data-act=import-csv]'), 'settings has plates and CSV import');
  const settings = (await (await fetch(base + '/api/bootstrap')).json()).settings; assert(!settings.plates.split(',').includes('25'), 'Go server default has no 25 kg plate: ' + settings.plates);
  // log a game through the UI
  await go('/log/basketball'); click('[data-act=sub][data-v=game]'); await sleep(150);
  for (let i = 0; i < 4; i++) { click('[data-act=bb-step][data-k=fgm][data-d="1"]'); click('[data-act=bb-step][data-k=fga][data-d="1"]'); }
  click('[data-act=bb-step][data-k=tpm][data-d="1"]'); click('[data-act=bb-result][data-v=L]'); input('[data-bind="rv.tips"]', 'Desktop tip'); click('#save'); await sleep(900);
  const acts = await (await fetch(base + '/api/activities')).json(); const g = acts.find(a => a.review && a.review.tips === 'Desktop tip');
  assert(g && g.bball.fgm === 4 && g.bball.tpm === 1 && g.bball.pts === 9 && g.bball.result === 'L' && g.points === 9, 'game stored by the Go backend: ' + JSON.stringify(g && g.bball)); console.log('box score through the Go backend: ok (pts', g.bball.pts + ')');
  // CSV download has the new columns
  const csv = await (await fetch(base + '/api/export.csv')).text(); assert(/review_rating,went_well,mistakes,tips,drill/.test(csv)); console.log('csv export columns: ok');
  console.log('ERRORS:', errs.length); errs.slice(0, 6).forEach(e => console.log(' -', e)); console.log(errs.length ? 'DESKTOP FAIL' : 'DESKTOP OK'); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error('DESKTOP FAIL:', e.message); process.exit(1); });
