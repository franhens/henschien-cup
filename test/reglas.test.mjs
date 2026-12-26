import test from 'node:test';
import assert from 'node:assert/strict';
import { strokes, compute } from '../public/js/scoring.js';
import { initial, apply, publicView, handle } from '../netlify/lib/core.mjs';

const course = initial().course;
const mk = (sizes, hcp = 0) => {
  const players = []; let i = 0;
  for (const n of sizes) for (let k = 0; k < n; k++) players.push({ id: `p${++i}`, name: `J${i}`, hcp, line: (k % 4) + 1 });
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
test('long drive: gana la última línea; best approach: la menor distancia', () => {
  const s = mk([5, 5]);
  s.ld = { 1: { p: 'p1', t: 10 }, 2: { p: 'p7', t: 20 }, 3: { p: null, t: 30 } };
  s.ba = { 1: { p: 'p1', cm: 420, t: 10 }, 2: { p: 'p7', cm: 385, t: 20 } };
  const c = compute(s);
  assert.equal(c.ld.player.id, 'p7'); assert.equal(c.ba.player.id, 'p7'); assert.equal(c.ld.firm, false);
});
test('el incompleto no gana la medal al cierre', () => {
  const s = mk([2, 1]);
  s.scores = { p1: plus(0), p2: plus(1), p3: plus(-1).map((v, i) => (i > 15 ? 0 : v)) };
  let c = compute(s);
  assert.equal(c.medalLead[0].p.id, 'p3');
  s.phase = 'done'; c = compute(s);
  assert.equal(c.medalLead[0].p.id, 'p1');
});
test('desempate por últimos 9', () => {
  const s = mk([2, 1]);
  const a = plus(0); a[0]++; const b = plus(0); b[17]++;
  s.scores = { p1: b, p2: a, p3: plus(2) };
  assert.deepEqual(compute(s).medal.map((m) => [m.p.id, m.pos]), [['p2', 1], ['p1', 2], ['p3', 3]]);
});
test('desempate por últimos 6, por últimos 3 y, si siguen iguales, empate para el hoyo de desempate', () => {
  const play = (x, y) => { // x e y: hoyos donde cada uno hizo un golpe de más
    const s = mk([2]); const [a, b] = [x, y].map((hs) => { const r = plus(0); hs.forEach((h) => { r[h - 1]++; }); return r; });
    s.scores = { p1: a, p2: b }; return compute(s).medal.map((m) => [m.p.id, m.pos]);
  };
  assert.deepEqual(play([14], [11]), [['p2', 1], ['p1', 2]]);
  assert.deepEqual(play([17], [14]), [['p2', 1], ['p1', 2]]);
  assert.deepEqual(play([18], [16]), [['p1', 1], ['p2', 1]]);
});
test('el desempate espera a que todos terminen los 18', () => {
  const s = mk([3]); const a = plus(0); a[0]++; const b = plus(0); b[17]++;
  const c = plus(0); c[1]++; c[17] = 0; // va igualado, le falta el 18
  s.scores = { p1: a, p2: b, p3: c };
  assert.deepEqual(compute(s).medal.map((m) => m.pos), [1, 1, 1]);
  c[2] += 5; assert.deepEqual(compute(s).medal.map((m) => m.pos), [1, 1, 3]); c[2] -= 5; // aunque el que falta vaya lejos
  c[17] = course.par[17] + 1; // termina un golpe atrás: recién ahí se desempata
  assert.deepEqual(compute(s).medal.map((m) => [m.p.id, m.pos]), [['p1', 1], ['p2', 2], ['p3', 3]]);
  c[17] = 0; s.phase = 'done'; // cerrada la partida, el incompleto no frena el desempate
  assert.deepEqual(compute(s).medal.map((m) => [m.p.id, m.pos]), [['p1', 1], ['p2', 2], ['p3', 3]]);
});
test('servidor: cada marker solo en su línea, tope 10 y anotaciones viejas', () => {
  const s = initial(); const admin = { role: 'admin' }; const m1 = { role: 'score', line: 1 }; const m2 = { role: 'score', line: 2 }; const view = { role: 'view' };
  apply(s, { type: 'player', player: { name: 'Ana', hcp: 18, line: 1 } }, admin);
  assert.throws(() => apply(s, { type: 'player', player: { name: 'X', hcp: 18, line: 4 } }, admin), /línea/);
  const [a] = s.players; const base = { type: 'score', gid: s.gid, hole: 1, p: a.id };
  assert.throws(() => apply(s, { ...base, g: 5 }, m1), /no está en juego/);
  apply(s, { type: 'phase', phase: 'live' }, admin);
  assert.throws(() => apply(s, { ...base, g: 11 }, m1), /1 a 10/);
  assert.throws(() => apply(s, { ...base, g: 5 }, m2), /línea 2/);
  assert.throws(() => apply(s, { ...base, g: 5, line: 2 }, m2), /línea 2/);
  for (const type of ['ld', 'ba']) assert.throws(() => apply(s, { type, gid: s.gid, line: 1, p: null }, m2), /línea 2/);
  for (const op of [{ type: 'phase', phase: 'done' }, { type: 'clear' }, { type: 'removePlayer', id: a.id }]) {
    assert.throws(() => apply(s, op, m1), /admin/);
    assert.throws(() => apply(s, op, view), /entrar con PIN/);
  }
  assert.throws(() => apply(s, { ...base, g: 4 }, view), /entrar con PIN/);
  apply(s, { ...base, g: 5, t: 200 }, m1, 1000);
  apply(s, { ...base, g: 7, t: 100 }, m1, 1000);
  assert.equal(publicView(s).scores[a.id][0], 5);
  apply(s, { ...base, g: 6 }, admin);
  assert.equal(publicView(s).scores[a.id][0], 6);
  assert.throws(() => apply(s, { ...base, g: 11 }, admin), /1 a 10/);
  apply(s, { ...base, g: 10 }, admin);
  assert.equal(publicView(s).scores[a.id][0], 10);
  s.scores[a.id][1].g = 12; // cargado antes de que el tope fuera 10
  assert.equal(publicView(s).scores[a.id][0], 10);
});
test('accesos: ver es libre, un PIN por línea, admin todo', async () => {
  let mem = null;
  const store = { read: async () => mem, update: async (fn) => { const s = structuredClone(mem ?? initial()); const r = fn(s); mem = s; return r; } };
  const get = (key) => handle(store, { method: 'GET', key });
  const post = (key, body) => handle(store, { method: 'POST', key, body });
  assert.equal((await get()).hasAdmin, false);
  assert.equal((await post(null, { setupPin: '1234567' })).role, 'admin');
  const pub = await get();
  assert.equal(pub.role, 'view'); assert.equal(pub.hasAdmin, true); assert.equal(pub.markerPins, undefined);
  assert.ok(!JSON.stringify(pub).match(/salt|hash/));
  assert.equal((await get('1234567')).role, 'admin');
  for (const [pin, line] of [['123', 1], ['456', 2], ['789', 3]]) { const d = await get(pin); assert.equal(d.role, 'score'); assert.equal(d.line, line); assert.equal(d.markerPins, undefined); }
  await assert.rejects(get('12345678'), /no es correcto/);
  for (const k of [null, '123']) assert.equal((await post(k, { ops: [{ type: 'clear' }] })).results[0].status, 403);
  assert.equal((await post('1234567', { ops: [{ type: 'clear' }] })).results[0].ok, true);
  await assert.rejects(post(null, { setupPin: '7654321' }), /Ya hay/);
});
test('cambiar los PIN anula los anteriores y cierra todas las sesiones', async () => {
  let mem = null;
  const store = { read: async () => mem, update: async (fn) => { const s = structuredClone(mem ?? initial()); const r = fn(s); mem = s; return r; } };
  const get = (key) => handle(store, { method: 'GET', key });
  const pins = async (key, markers, admin) => (await handle(store, { method: 'POST', key, body: { ops: [{ type: 'pins', markers, admin }] } }));
  await handle(store, { method: 'POST', body: { setupPin: '1234567' } });
  const nuevos = ['111222', '333444', '555666'];
  assert.equal((await pins('123', nuevos, '777888')).results[0].status, 403);
  for (const [m, a] of [[['123', '333444', '555666'], '777888'], [nuevos, '111222'], [nuevos, '1234567'], [nuevos.slice(1), '777888']]) assert.equal((await pins('1234567', m, a)).results[0].status, 400);
  assert.equal((await get('123')).line, 1);
  assert.deepEqual((await pins('1234567', nuevos, '777888')).markerPins, nuevos);
  for (const k of ['123', '456', '789', '1234567']) await assert.rejects(get(k), (e) => e.status === 401);
  for (const [i, k] of nuevos.entries()) assert.equal((await get(k)).line, i + 1);
  assert.equal((await get('777888')).role, 'admin');
  assert.ok(!JSON.stringify(await get()).includes('111222'));
  await handle(store, { method: 'POST', key: '777888', body: { ops: [{ type: 'clear' }] } });
  assert.equal((await get('111222')).line, 1);
});
test('empate en la medal (prueba real)', () => {
  const s = mk([1, 2]);
  [6, 25, 25].forEach((h, i) => { s.players[i].hcp = h; });
  s.scores = { p1: [5], p2: [6], p3: [8] };
  const c = compute(s);
  assert.deepEqual(c.medalLead.map((x) => x.p.id), ['p1', 'p2']);
});
