'use strict';
/* Drill lists for rehab, mobility, agility and "other" sessions.
   One drill per line:   Copenhagen plank 3x30s   |   Glute bridge 3x12   |   Hip 90/90 2x45s - left side first   |   Foam rolling 5min   |   Cat-cow */
(function (root) {
  const UNIT = '(?:s|sec|secs|seconds?|"|m|min|mins|minutes?)';
  const toSecs = (n, u) => (/^m/i.test(u || '') ? n * 60 : n);

  function parseLine(line) {
    let text = String(line || '').trim(); if (!text) return null;
    let note = '';
    const dash = text.search(/\s[-–—]\s/);               // "... - note"
    if (dash > 0) { note = text.slice(dash).replace(/^\s[-–—]\s/, '').trim(); text = text.slice(0, dash).trim(); }
    const par = text.match(/^(.*?)\s*\(([^)]*)\)\s*$/);  // "... (note)" only when it holds no numbers (so "Cone drill (5-10-5)" stays a name)
    if (par && !/\d/.test(par[2])) { note = note || par[2].trim(); text = par[1].trim(); }
    let sets = 1, reps = 0, secs = 0, name = text;
    // trailing "3x12", "3x30s", "30s", "2 min", "3 rounds": must be separated from the name by a space
    let m = text.match(new RegExp('^(.*\\S)\\s+(\\d+)\\s*[x×]\\s*(\\d+)\\s*(' + UNIT + ')?\\s*$', 'i'));
    if (m) { name = m[1]; sets = +m[2]; if (m[4]) secs = toSecs(+m[3], m[4]); else reps = +m[3]; }
    else if ((m = text.match(new RegExp('^(.*\\S)\\s+(\\d+)\\s*(' + UNIT + ')\\s*$', 'i')))) { name = m[1]; secs = toSecs(+m[2], m[3]); }
    else if ((m = text.match(/^(.*\S)\s+(\d+)\s*(?:rounds?|reps?)\s*$/i))) { name = m[1]; if (/round/i.test(m[0])) sets = +m[2]; else reps = +m[2]; }
    else if ((m = text.match(/^(.*\S)\s+(\d+)\s*[x×]\s*$/i))) { name = m[1]; sets = +m[2]; }
    name = name.replace(/\s+/g, ' ').trim();
    return name ? { name, sets, reps, secs, note } : null;
  }
  const parse = text => String(text || '').split(/\r?\n/).map(parseLine).filter(Boolean);

  const fmtSecs = s => (s >= 120 && s % 60 === 0 ? `${s / 60}min` : `${s}s`);
  function lineOf(it) {
    let q = '';
    if (it.secs) q = it.sets > 1 ? `${it.sets}x${it.secs}s` : fmtSecs(it.secs);
    else if (it.reps) q = `${it.sets || 1}x${it.reps}`;
    else if (it.sets > 1) q = `${it.sets}x`;
    return (it.name + (q ? ' ' + q : '') + (it.note ? ' - ' + it.note : '')).trim();
  }
  const toText = items => (items || []).map(lineOf).join('\n');
  const describe = it => (it.secs ? (it.sets > 1 ? `${it.sets} × ${it.secs}s` : fmtSecs(it.secs)) : it.reps ? `${it.sets || 1} × ${it.reps}` : it.sets > 1 ? `${it.sets} rounds` : '');

  const PRESETS = {
    Rehab: ['Copenhagen plank', 'Nordic curl', 'Glute bridge', 'Single-leg glute bridge', 'Band external rotation', 'Band pull-apart', 'Wall slides', 'Terminal knee extension', 'Slow calf raise', 'Tibialis raise', 'Dead bug', 'Bird dog', 'Side plank'],
    Mobility: ['Hip 90/90', "World's greatest stretch", 'Cat-cow', 'Thoracic rotations', 'Couch stretch', 'Pigeon pose', 'Hamstring flossing', 'Shoulder CARs', 'Hip CARs', 'Deep squat hold', 'Ankle rocks', 'Foam rolling', 'Child pose'],
    Agility: ['Ladder in-out', 'Ladder lateral', 'Cone drill (5-10-5)', 'T-drill', 'Shuttle sprints', 'Defensive slides', 'Lateral bounds', 'Skater jumps', 'Box jumps', 'Broad jumps', 'Jump rope', 'High knees', 'Acceleration sprints'],
    Core: ['Plank', 'Hollow hold', 'Pallof press', 'Ab wheel', 'Hanging knee raise', 'Russian twist'],
  };
  const SUBTYPES = ['Rehab', 'Prehab', 'Mobility', 'Stretching', 'Agility', 'Plyometrics', 'Core', 'Conditioning'];
  const AREAS = ['Ankle', 'Knee', 'Hip', 'Back', 'Shoulder', 'Elbow/Wrist', 'Neck', 'Full body'];
  const presetGroupFor = sub => (/agil|plyo|condition|speed/i.test(sub) ? 'Agility' : /core/i.test(sub) ? 'Core' : /rehab|prehab/i.test(sub) ? 'Rehab' : 'Mobility');

  // body areas live in the notes as a leading "[Knee, Hip] " tag, so no extra database column is needed
  const splitAreas = notes => { const m = String(notes || '').match(/^\[([^\]]*)\]\s*/); return m ? { areas: m[1].split(',').map(x => x.trim()).filter(Boolean), text: String(notes).slice(m[0].length) } : { areas: [], text: String(notes || '') }; };
  const joinAreas = (areas, text) => (areas && areas.length ? `[${areas.join(', ')}] ` : '') + (text || '');

  const api = { parseLine, parse, toText, lineOf, describe, PRESETS, SUBTYPES, AREAS, presetGroupFor, splitAreas, joinAreas };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HadidDrills = api;
})(typeof window !== 'undefined' ? window : globalThis);
