import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { VERSION } from '../../public/js/scoring.js';

const PAR = [4, 3, 4, 4, 5, 5, 3, 4, 4, 5, 4, 3, 4, 4, 5, 3, 4, 4];
const SI = [1, 13, 17, 11, 7, 9, 15, 3, 5, 18, 10, 14, 12, 6, 2, 16, 8, 4];
const MAX_LINES = 3;
const MAX_PLAYERS = 24;
const MAX_GROSS = 10; // igual que en public/js/scoring.js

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

// PIN inicial del marker de cada línea (1, 2 y 3). Solo sirve para anotar en esa línea.
// Dejan de valer apenas el admin los cambia desde la app (quedan en la base, no en el código).
export const MARKER_PINS = ['123', '456', '789'];

export function initial() {
  return {
    gid: uid(), phase: 'setup', admin: null,
    course: { par: PAR, si: SI }, players: [], scores: {}, ld: {}, ba: {},
  };
}

// Lo que ve cualquiera con el link: todo, menos el PIN.
export function publicView(s) {
  const scores = {};
  for (const p of s.players) {
    const row = Array(18).fill(0);
    for (const [h, c] of Object.entries(s.scores[p.id] || {})) row[h - 1] = Math.min(c.g, MAX_GROSS);
    scores[p.id] = row;
  }
  return {
    gid: s.gid, phase: s.phase, course: s.course,
    players: s.players.map(({ id, name, hcp, line }) => ({ id, name, hcp, line })), scores, ld: s.ld, ba: s.ba,
  };
}

// Sin PIN se puede ver todo. Con PIN: marker (score) de una línea, o admin.
export function whoIs(s, key, envPin) {
  const k = String(key ?? '');
  if (!k) return { role: 'view' };
  if (envPin && same(k, envPin)) return { role: 'admin' };
  if (s?.admin && same(hash(s.admin.salt, k), s.admin.hash)) return { role: 'admin' };
  const i = markerPins(s).findIndex((p) => same(k, p));
  if (i >= 0) return { role: 'score', line: i + 1 };
  fail(401, 'Ese PIN no es correcto.');
}

const markerPins = (s) => s?.markerPins ?? MARKER_PINS;

const int = (v, lo, hi, msg) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) fail(400, msg);
  return v;
};

function cleanPlayer(d) {
  const name = String(d?.name ?? '').trim().slice(0, 30);
  if (!name) fail(400, 'Falta el nombre.');
  return {
    name,
    hcp: int(d.hcp, -10, 54, 'El handicap tiene que ser un número entero, hasta 54.'),
    line: int(d.line, 1, MAX_LINES, 'Elegí la línea.'),
  };
}

const PLAY = new Set(['score', 'ld', 'ba']);

// Aplica una operación sobre el estado (lo modifica).
export function apply(s, op, who, now = Date.now()) {
  const { role } = who;
  if (role === 'view') fail(403, 'Para modificar hay que entrar con PIN.');
  if (PLAY.has(op.type)) return play(s, op, who, now);
  if (role !== 'admin') fail(403, 'Solo el admin puede hacer esto.');
  switch (op.type) {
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
    case 'pins': { // PIN nuevos para todos: los anteriores dejan de valer y esos teléfonos se desloguean
      const pins = [...(Array.isArray(op.markers) ? op.markers : []), op.admin].map((p) => String(p ?? ''));
      if (pins.length !== MAX_LINES + 1) fail(400, 'Faltan PIN.');
      if (!pins.every((p) => /^\d{6,10}$/.test(p))) fail(400, 'Cada PIN tiene que tener entre 6 y 10 números.');
      if (new Set(pins).size !== pins.length) fail(400, 'Los PIN tienen que ser todos distintos.');
      if (pins.some((p) => markerPins(s).some((x) => same(x, p)) || (s.admin && same(hash(s.admin.salt, p), s.admin.hash)))) fail(400, 'Hay un PIN que ya se usaba. Elegí uno nuevo.');
      const salt = uid();
      s.markerPins = pins.slice(0, MAX_LINES);
      s.admin = { salt, hash: hash(salt, pins[MAX_LINES]) };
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
  const admin = who.role === 'admin';
  const mine = (line) => { if (!admin && line !== who.line) fail(403, `Tu PIN es de la línea ${who.line}: no podés anotar en otra.`); };
  if (op.gid !== s.gid) fail(410, 'Ese resultado era de una partida anterior.');
  if (!admin && s.phase !== 'live') fail(409, 'La partida no está en juego.');
  // Los celulares sin señal mandan tarde: gana la anotación más nueva de cada casillero.
  const stamp = (old) => {
    if (admin) return Math.max(now, (old ?? 0) + 1);
    return Math.min(Number(op.t) || now, now);
  };
  if (op.type === 'score') {
    const p = s.players.find((x) => x.id === op.p) || fail(404, 'Ese jugador ya no está.');
    mine(p.line);
    const h = int(op.hole, 1, 18, 'Hoyo inválido.');
    if (op.g !== null) int(op.g, 1, MAX_GROSS, `El score va de 1 a ${MAX_GROSS}.`);
    const row = (s.scores[p.id] ??= {});
    const t = stamp(row[h]?.t);
    if (row[h] && row[h].t > t) return;
    row[h] = { g: op.g ?? 0, t };
    return;
  }
  const line = int(op.line, 1, MAX_LINES, 'Línea inválida.');
  mine(line);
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

// store: { read() -> estado|null, update(fn) -> resultado de fn }
// update entrega el estado con la fila bloqueada: dos líneas nunca se pisan.
export async function handle(store, req, envPin) {
  const reply = (s, who) => ({ ...who, app: VERSION, hasAdmin: !!(s.admin || envPin), state: publicView(s), ...(who.role === 'admin' ? { markerPins: markerPins(s), envAdmin: !!envPin } : {}) });
  if (req.method === 'GET') {
    const s = await store.read();
    return reply(s ?? initial(), whoIs(s, req.key, envPin));
  }
  const { ops, setupPin } = req.body || {};
  if (setupPin === undefined && (!Array.isArray(ops) || ops.length > 300)) fail(400, 'Pedido inválido.');
  return store.update((s) => {
    delete s.keys; delete s.codes; // accesos de versiones anteriores
    if (setupPin !== undefined) {
      if (s.admin || envPin) fail(409, 'Ya hay un admin. Entrá con tu PIN.');
      if (!/^\d{6,10}$/.test(String(setupPin))) fail(400, 'El PIN tiene que tener entre 6 y 10 números.');
      const salt = uid();
      s.admin = { salt, hash: hash(salt, String(setupPin)) };
      return reply(s, { role: 'admin' });
    }
    const who = whoIs(s, req.key, envPin);
    const results = ops.map((op) => {
      try { apply(s, op, who); return { ok: true }; }
      catch (e) {
        if (!(e instanceof ApiError)) throw e;
        return { ok: false, status: e.status, error: e.message };
      }
    });
    return { ...reply(s, who), results };
  });
}
