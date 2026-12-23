import test from 'node:test';
import assert from 'node:assert/strict';
import { strokes, points, compute } from '../public/js/scoring.js';
import { initial, apply, publicView } from '../netlify/lib/core.mjs';

const course = initial().course;
const mk = (sizes, hcp = 0) => {
  const players = []; let i = 0;
  for (const [team, n] of Object.entries(sizes)) for (let k = 0; k < n; k++) players.push({ id: `p${++i}`, name: `J${i}`, hcp, line: (k % 4) + 1, team });
  return { phase: 'live', course, players, scores: {}, ld: {}, ba: {} };
};
const plus = (d) => course.par.map((p) => p + d);

test('la tarjeta es válida', () => {
  assert.equal(course.par.reduce((a, b) => a + b), 72);
  assert.deepEqual([...course.si].sort((a, b) => a - b), Array.from({ length: 18 }, (_, i) => i + 1));
});
test('los golpes repartidos suman el handicap', () => {
  for (let h = -10; h <= 54; h++) assert.equal(course.si.reduce((a, s) => a + strokes(h, s), 0), h);
  assert.equal(strokes(20, 2), 2); assert.equal(strokes(20, 3), 1); assert.equal(strokes(5, 5), 1); assert.equal(strokes(5, 6), 0);
  assert.equal(strokes(-1, 18), -1);
});
test('puntos por hoyo', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 12].map((n) => points(n, 4)), [4, 3, 2, 1, 0, -1, -1]);
});
test('equipos: 6 y 6 o 5 y 5 suma directa, 6 y 5 con equivalente, bonus después', () => {
  const par = (sizes) => { const s = mk(sizes); s.players.forEach((p) => { s.scores[p.id] = plus(0); }); return s; };
  assert.deepEqual(compute(par({ azul: 6, rojo: 6 })).teams.map((t) => t.total), [108, 108]);
  assert.deepEqual(compute(par({ azul: 5, rojo: 5 })).teams.map((t) => t.total), [90, 90]);
  const s = par({ azul: 6, rojo: 5 });
  assert.deepEqual(compute(s).teams.map((t) => Math.round(t.total)), [108, 108]);
  s.ld = { 3: { p: 'p11', t: 1 } };
  const [first] = compute(s).teams;
  assert.equal(first.id, 'rojo'); assert.equal(first.raw, 90); assert.equal(Math.round(first.total), 110);
});
test('long drive: gana la última línea; best approach: la menor distancia', () => {
  const s = mk({ azul: 5, rojo: 5 });
  s.ld = { 1: { p: 'p1', t: 10 }, 2: { p: 'p6', t: 20 }, 3: { p: null, t: 30 } };
  s.ba = { 1: { p: 'p1', cm: 420, t: 10 }, 2: { p: 'p6', cm: 385, t: 20 } };
  const c = compute(s);
  assert.equal(c.ld.player.id, 'p6'); assert.equal(c.ba.player.id, 'p6'); assert.equal(c.ld.firm, false);
  assert.equal(c.teams.find((t) => t.id === 'rojo').total, 4);
});
test('medal y mejor gross no se repiten; el incompleto no gana al cierre', () => {
  const s = mk({ azul: 2, rojo: 1 });
  s.scores = { p1: plus(0), p2: plus(1), p3: plus(-1).map((v, i) => (i > 15 ? 0 : v)) };
  let c = compute(s);
  assert.equal(c.medalLead[0].p.id, 'p3');
  s.phase = 'done'; c = compute(s);
  assert.equal(c.medalLead[0].p.id, 'p1'); assert.equal(c.grossLead[0].p.id, 'p2');
});
test('desempate por últimos 9', () => {
  const s = mk({ azul: 2, rojo: 1 });
  const a = plus(0); a[0]++; const b = plus(0); b[17]++;
  s.scores = { p1: b, p2: a, p3: plus(2) };
  assert.deepEqual(compute(s).medal.map((m) => [m.p.id, m.pos]), [['p2', 1], ['p1', 2], ['p3', 3]]);
});
test('servidor: permisos, tope 12 y anotaciones viejas', () => {
  const s = initial(); const ad = { admin: true };
  apply(s, { type: 'player', player: { name: 'Ana', hcp: 18, line: 1, team: 'azul' } }, ad);
  apply(s, { type: 'player', player: { name: 'Beto', hcp: 9, line: 2, team: 'rojo' } }, ad);
  const [a, b] = s.players; const base = { type: 'score', gid: s.gid, hole: 1 };
  assert.throws(() => apply(s, { ...base, p: a.id, g: 5 }, { line: 1 }), /no está en juego/);
  apply(s, { type: 'phase', phase: 'live' }, ad);
  assert.throws(() => apply(s, { ...base, p: a.id, g: 13 }, { line: 1 }), /1 a 12/);
  assert.throws(() => apply(s, { ...base, p: b.id, g: 5 }, { line: 1 }), /no juega en tu línea/);
  assert.throws(() => apply(s, { type: 'phase', phase: 'done' }, { line: 1 }), /organizador/);
  apply(s, { ...base, p: a.id, g: 5, t: 200 }, { line: 1 }, 1000);
  apply(s, { ...base, p: a.id, g: 7, t: 100 }, { line: 1 }, 1000);
  assert.equal(publicView(s).scores[a.id][0], 5);
  assert.ok(!JSON.stringify(publicView(s)).includes(s.codes[0]));
});
