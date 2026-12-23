import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const PAR = [4, 3, 4, 4, 5, 5, 3, 4, 4, 5, 4, 3, 4, 4, 5, 3, 4, 4];
const SI = [1, 13, 17, 11, 7, 9, 15, 3, 5, 18, 10, 14, 12, 6, 2, 16, 8, 4];
const TEAMS = ['azul', 'blanco', 'rojo'];
const MAX_LINES = 6;
const MAX_PLAYERS = 24;

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (s, m) => { throw new ApiError(s, m); };
const uid = () => randomBytes(5).toString('hex');
const hash = (salt, pin) => createHash('sha256').update(`${salt}:${pin}`).digest('hex');
const same = (a, b) => {
  const x = createHash('sha256').update(String(a)).digest();
  const y = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(x, y);
};

export function initial() {
  const codes = new Set();
  while (codes.size < MAX_LINES) codes.add(String(randomInt(1000, 10000)));
  return {
    gid: uid(), phase: 'setup', admin: null, codes: [...codes],
    course: { par: PAR, si: SI }, players: [], scores: {}, ld: {}, ba: {},
  };
}

// Lo que puede ver cualquiera: sin PIN ni códigos de línea.
export function publicView(s) {
  const scores = {};
  for (const p of s.players) {
    const row = Array(18).fill(0);
    for (const [h, c] of Object.entries(s.scores[p.id] || {})) row[h - 1] = c.g;
    scores[p.id] = row;
  }
  return {
    gid: s.gid, phase: s.phase, hasAdmin: !!s.admin, course: s.course,
    players: s.players, scores, ld: s.ld, ba: s.ba,
  };
}

export function whoIs(s, auth, envPin) {
  if (auth?.pin) {
    const pin = String(auth.pin);
    if (envPin && same(pin, envPin)) return { admin: true };
    if (s.admin && same(hash(s.admin.salt, pin), s.admin.hash)) return { admin: true };
    fail(401, 'El PIN no es correcto.');
  }
  if (auth?.code) {
    const i = s.codes.indexOf(String(auth.code));
    if (i >= 0) return { line: i + 1 };
    fail(401, 'Ese código no corresponde a ninguna línea.');
  }
  fail(401, 'Falta el código.');
}

const int = (v, lo, hi, msg) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) fail(400, msg);
  return v;
};

function cleanPlayer(d) {
  const name = String(d?.name ?? '').trim().slice(0, 30);
  if (!name) fail(400, 'Falta el nombre.');
  if (!TEAMS.includes(d.team)) fail(400, 'Elegí el equipo.');
  return {
    name, team: d.team,
    hcp: int(d.hcp, -10, 54, 'El handicap tiene que ser un número entero, hasta 54.'),
    line: int(d.line, 1, MAX_LINES, 'Elegí la línea.'),
  };
}

const PLAY = new Set(['score', 'ld', 'ba']);

// Aplica una operación sobre el estado (lo modifica).
export function apply(s, op, who, now = Date.now()) {
  if (PLAY.has(op.type)) return play(s, op, who, now);
  if (!who.admin) fail(403, 'Solo el organizador puede hacer esto.');
  switch (op.type) {
    case 'login': return;
    case 'player': {
      const d = cleanPlayer(op.player);
      if (op.player.id) {
        const p = s.players.find((x) => x.id === op.player.id) || fail(404, 'Ese jugador ya no está.');
        Object.assign(p, d);
      } else {
        if (s.players.length >= MAX_PLAYERS) fail(400, `El máximo es ${MAX_PLAYERS} jugadores.`);
        s.players.push({ id: uid(), ...d });
      }
      return;
    }
    case 'removePlayer':
      s.players = s.players.filter((p) => p.id !== op.id);
      delete s.scores[op.id];
      return;
    case 'course': {
      const { par, si } = op.course || {};
      if (!Array.isArray(par) || par.length !== 18 || !Array.isArray(si) || si.length !== 18) fail(400, 'Faltan hoyos.');
      par.forEach((v) => int(v, 3, 6, 'El par va de 3 a 6.'));
      si.forEach((v) => int(v, 1, 18, 'Los handicaps van del 1 al 18.'));
      if (new Set(si).size !== 18) fail(400, 'Hay un handicap de hoyo repetido.');
      s.course = { par: [...par], si: [...si] };
      return;
    }
    case 'phase':
      if (!['setup', 'live', 'done'].includes(op.phase)) fail(400, 'Estado inválido.');
      if (op.phase === 'live' && !s.players.length) fail(400, 'Primero cargá los jugadores.');
      s.phase = op.phase;
      return;
    case 'clear': // borra resultados, conserva jugadores
      Object.assign(s, { gid: uid(), phase: 'setup', scores: {}, ld: {}, ba: {} });
      return;
    default: fail(400, 'Operación desconocida.');
  }
}

function play(s, op, who, now) {
  if (op.gid !== s.gid) fail(410, 'Ese resultado era de una partida anterior.');
  if (!who.admin && s.phase !== 'live') fail(409, 'La partida no está en juego.');
  // Los celulares sin señal mandan tarde: gana la anotación más nueva de cada casillero.
  const stamp = (old) => {
    if (who.admin) return Math.max(now, (old ?? 0) + 1);
    return Math.min(Number(op.t) || now, now);
  };
  if (op.type === 'score') {
    const p = s.players.find((x) => x.id === op.p) || fail(404, 'Ese jugador ya no está.');
    if (!who.admin && p.line !== who.line) fail(403, `${p.name} no juega en tu línea.`);
    const h = int(op.hole, 1, 18, 'Hoyo inválido.');
    if (op.g !== null) int(op.g, 1, 12, 'El score va de 1 a 12.');
    const row = (s.scores[p.id] ??= {});
    const t = stamp(row[h]?.t);
    if (row[h] && row[h].t > t) return;
    row[h] = { g: op.g ?? 0, t };
    return;
  }
  const line = who.admin ? int(op.line, 1, MAX_LINES, 'Línea inválida.') : who.line;
  const box = s[op.type];
  const old = box[line];
  const u = stamp(old?.u);
  if (old && old.u > u) return;
  if (op.p !== null) {
    const p = s.players.find((x) => x.id === op.p) || fail(404, 'Ese jugador ya no está.');
    if (p.line !== line) fail(400, `${p.name} no juega en esa línea.`);
  }
  // t = momento en que la línea pasó por el hoyo; corregir después no cambia el orden.
  const claim = { p: op.p, t: old?.t ?? u, u };
  if (op.type === 'ba' && op.p !== null) claim.cm = int(op.cm, 0, 10000, 'Revisá la distancia.');
  box[line] = claim;
}

// store: { read() -> {data, etag}|null, write(data, etag|null) -> boolean }
export async function handle(store, req, envPin) {
  if (req.method === 'GET') {
    const cur = await store.read();
    return publicView(cur?.data ?? { ...initial(), gid: '' });
  }
  const { auth, ops, setupPin } = req.body || {};
  for (let i = 0; i < 12; i++) {
    const cur = await store.read();
    const s = cur ? structuredClone(cur.data) : initial();
    let who; let results = [];
    if (setupPin !== undefined) {
      if (s.admin) fail(409, 'Ya hay un organizador. Entrá con el PIN.');
      if (!/^\d{6,10}$/.test(String(setupPin))) fail(400, 'El PIN tiene que tener entre 6 y 10 números.');
      const salt = uid();
      s.admin = { salt, hash: hash(salt, String(setupPin)) };
      who = { admin: true };
    } else {
      if (!Array.isArray(ops) || ops.length > 300) fail(400, 'Pedido inválido.');
      who = whoIs(s, auth, envPin);
      results = ops.map((op) => {
        try { apply(s, op, who); return { ok: true }; }
        catch (e) {
          if (!(e instanceof ApiError)) throw e;
          return { ok: false, status: e.status, error: e.message };
        }
      });
    }
    const out = { state: publicView(s), results, who };
    if (who.admin) out.codes = s.codes;
    if (cur && JSON.stringify(cur.data) === JSON.stringify(s)) return out;
    if (await store.write(s, cur?.etag ?? null)) return out;
    await new Promise((r) => setTimeout(r, 30 + Math.random() * 120 * (i + 1)));
  }
  fail(503, 'Hay muchos guardando a la vez. Probá de nuevo.');
}
