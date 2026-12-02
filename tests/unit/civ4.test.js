// Content pack 1: event deck, wonders, great people, inventions with prerequisites, head-start scenarios.
const { test } = require('node:test'), assert = require('node:assert/strict'), path = require('path'), fs = require('fs');
['worldgen.js', 'nn.js', 'civ.js', 'civ_econ.js', 'civ_lang.js', 'civ_nations.js', 'civ_gov.js', 'civ_war.js', 'civ_events.js', 'civ_resources.js', 'civ_sea.js', 'civ_food.js'].forEach(f => require(path.join(__dirname, '..', '..', 'js', f)));
const { Civ, Brain } = globalThis, FOUNDERS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'founders.js'), 'utf8').match(/CIV_FOUNDERS = (.*);/s)[1]);
const mk = (o = {}) => new Civ.World(Object.assign({ seed: 21, nations: 3, brains: Array.from({ length: 42 }, (_, i) => Brain.fromJSON(FOUNDERS[i % FOUNDERS.length])) }, o));
const finite = w => w.people.every(p => [p.x, p.y, p.health, p.hunger, p.joy, p.stress].every(Number.isFinite)) && w.liveNations().every(n => Number.isFinite(n.treasury) && Number.isFinite(n.opinion) && Number.isFinite(n.unrest));

test('content: a big deck of events, 13 wonders and 70 inventions, all well formed', () => {
  assert.ok(Civ.EVENT_DECK.length >= 60, 'events ' + Civ.EVENT_DECK.length); assert.equal(new Set(Civ.EVENT_DECK.map(e => e.id)).size, Civ.EVENT_DECK.length, 'unique event ids');
  assert.ok(Civ.EVENT_DECK.every(e => e.w > 0 && e.era >= 0 && e.era <= 6 && typeof e.run === 'function'));
  assert.equal(Civ.WONDERS.length, 13); assert.equal(Civ.INVENTIONS.length, 70); const ids = new Set(Civ.INVENTIONS.map(i => i.id)), by = Object.fromEntries(Civ.INVENTIONS.map(i => [i.id, i]));
  for (const i of Civ.INVENTIONS) for (const r of i.req || []) { assert.ok(ids.has(r), `${i.id} needs unknown ${r}`); if (by[r].k !== undefined && i.k !== undefined) assert.ok(by[r].k <= i.k, `${i.id} (k=${i.k}) needs later ${r} (k=${by[r].k})`); }
  const kinds = new Set(Civ.EVENT_DECK.map(e => e.kind)); for (const k of ['nature', 'people', 'politics', 'trade', 'culture', 'discovery', 'danger']) assert.ok(kinds.has(k), 'kind ' + k);
});
test('every single event runs on a developed world: returns text, never throws, never produces NaN', () => {
  const w = mk({ startK: 6000, noEvents: true }); for (let t = 0; t < Civ.YEAR * 3; t++) w.step(); const n = w.liveNations()[0]; n.treasury = 500; const bad = [];
  for (const e of Civ.EVENT_DECK) for (let k = 0; k < 4; k++) { try { const msg = e.run(Civ.eventContext(w, n)); if (msg !== null && typeof msg !== 'string') bad.push(e.id + ' returned ' + typeof msg); if (typeof msg === 'string' && !msg.includes(n.name) && !/^A |^An /.test(msg)) bad.push(e.id + ' text lacks the nation: ' + msg); } catch (x) { bad.push(e.id + ': ' + x.message); } }
  assert.deepEqual(bad, []); assert.ok(finite(w), 'no NaN afterwards');
});
test('over a long game: events, wonders and great people appear and the world stays sane', () => {
  const w = mk(); for (let t = 0; t < Civ.YEAR * 220; t++) { w.step(); if (!w.people.length) break; }
  assert.ok(w.people.length > 0, 'survives'); assert.ok(finite(w)); const text = w.events.map(e => e.text).join('\n');
  assert.ok(w.events.length > 60, 'a rich chronicle: ' + w.events.length); assert.ok((w.totals && true) && (w.greats || []).length >= 1, 'great people appear'); assert.ok(w.inventions.length >= 30, 'inventions: ' + w.inventions.length);
  assert.ok(w.liveNations().some(n => (n.wonders || []).length) || /completes the/.test(text) || w.era < 2, 'wonders get built once there is wealth and an age of tools');
});
test('events respect age and size: nothing modern happens in the stone age', () => {
  const w = mk(); assert.ok(Civ.EVENT_DECK.filter(e => e.era === 0).length >= 15, 'enough stone-age events'); for (let i = 0; i < 60; i++) w.eventsYear();
  assert.equal(w.events.filter(e => /broadcast|smog|breakthrough|Spaceport/.test(e.text)).length, 0); assert.ok(w.events.length > 5, 'but plenty happens: ' + w.events.length);
});
test('prerequisites: an invention waits for everything it needs', () => {
  const w = mk(); w.K = 20000; w.invSet.add('language'); for (let i = 0; i < 4; i++) w.checkInventions(); assert.equal(w.invSet.size, Civ.INVENTIONS.length, 'with enough knowledge, everything unlocks');
  const w2 = mk(); w2.K = 20000; w2.invSet = new Set(); w2.inventions = []; w2.checkInventions(); assert.ok(!w2.invSet.has('plough') || (w2.invSet.has('domestic') && w2.invSet.has('wheel')), 'order of the list never skips a prerequisite');
  const w3 = mk(); w3.K = 400; w3.checkInventions(); w3.invSet.delete('domestic'); w3.invSet.delete('plough'); w3.inventions = w3.inventions.filter(i => i.id !== 'domestic' && i.id !== 'plough'); w3.K = 10; w3.checkInventions(); assert.ok(!w3.invSet.has('plough'));
});
test('scenarios with a head start begin in the right age with the right tools', () => {
  const b = mk({ startK: 450 }); assert.ok(b.era >= 2 && b.invSet.has('wheel') && b.can.roads, 'bronze age start'); const m = mk({ startK: 2800 }); assert.ok(m.era >= 4 && m.invSet.has('law') && m.can.police && m.invSet.has('masonry'), 'medieval start');
  const i = mk({ startK: 5700 }); assert.ok(i.era >= 5 && i.invSet.has('steam') && i.inventions.length >= 35, 'industrial start: ' + i.inventions.length); for (const w of [b, m, i]) { for (let t = 0; t < Civ.YEAR * 3; t++) w.step(); assert.ok(w.people.length > 20 && finite(w)); }
});
