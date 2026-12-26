import { VERSION } from './scoring.js';
// Estado compartido, cola de anotaciones sin enviar y actualización en vivo.
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

export const db = { server: load('hc-state', null), queue: load('hc-queue', []), online: true, sending: false, markerPins: null, envAdmin: false, hasAdmin: null, error: '' };
// Quién usa este teléfono. Sin role: solo mira.
export const me = load('hc-me', { key: null, role: null, line: null });
function setMe(key, role, line = null) { me.key = key; me.role = role; me.line = line; save('hc-me', me); }
export function logout() { setMe(null, null); db.markerPins = null; emit(); }
const subs = new Set();
export const onChange = (f) => subs.add(f);
const emit = () => subs.forEach((f) => f());

async function call(body, key = me.key) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const headers = { 'content-type': 'application/json', ...(key ? { 'x-clave': key } : {}) };
    const r = await fetch('/api', { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body), signal: ctl.signal, cache: 'no-store' });
    const d = await r.json();
    db.online = true;
    if (!r.ok) throw Object.assign(new Error(d.error || 'Algo falló. Probá de nuevo.'), { status: r.status });
    return d;
  } catch (e) {
    if (e.status) throw e;
    db.online = false;
    throw Object.assign(new Error('Sin conexión. Probá de nuevo cuando vuelva la señal.'), { offline: true });
  } finally { clearTimeout(timer); }
}
// Si el servidor ya tiene una versión nueva, recarga la app: una sola vez por versión y sin interrumpir a quien está cargando algo.
// Lo anotado sin enviar queda guardado en el teléfono.
function update(v) {
  if (!(v > VERSION) || document.activeElement?.matches('input') || document.querySelector('#sheet')?.innerHTML) return;
  try { if (sessionStorage.getItem('hc-v') === String(v)) return; sessionStorage.setItem('hc-v', v); } catch { return; }
  location.reload();
}
function take(d) { update(d.app); db.server = d.state; save('hc-state', d.state); db.hasAdmin = d.hasAdmin; if (d.markerPins) { db.markerPins = d.markerPins; db.envAdmin = d.envAdmin; } }

// Lo que se muestra: lo del servidor más lo anotado en este teléfono que todavía no salió.
export function view() {
  if (!db.server) return null;
  const s = structuredClone(db.server);
  for (const { op, line } of db.queue) {
    if (op.gid !== s.gid) continue;
    if (op.type === 'score') { if (s.scores[op.p]) s.scores[op.p][op.hole - 1] = op.g || 0; }
    else s[op.type][line] = { p: op.p, cm: op.cm, t: s[op.type][line]?.t ?? op.t };
  }
  return s;
}

let seq = 0;
export async function refresh() {
  const n = ++seq; const key = me.key;
  try {
    const d = await call();
    if (n === seq && !db.sending && key === me.key) take(d); // descarta respuestas viejas
  } catch (e) { if (e.status === 401 && key === me.key) { logout(); refresh(); } }
  emit();
}

// Anota ya en pantalla y manda en segundo plano.
export function record(line, op) {
  op = { ...op, line, gid: db.server.gid, t: Date.now() };
  const cell = (x) => `${x.op.type}/${x.line}/${x.op.p && x.op.type === 'score' ? x.op.p : ''}/${x.op.hole ?? ''}`;
  const item = { key: me.key, line, op, id: Math.random().toString(36).slice(2) };
  db.queue = [...db.queue.filter((x) => cell(x) !== cell(item)), item];
  save('hc-queue', db.queue);
  emit();
  flush();
}

export async function flush() {
  if (db.sending || !db.queue.length) return;
  db.sending = true;
  const { key } = db.queue.find((x) => x.key === me.key) ?? db.queue[0];
  const batch = db.queue.filter((x) => x.key === key).slice(0, 200);
  let again = false;
  try {
    const r = await call({ ops: batch.map((x) => x.op) }, key);
    seq++;
    const drop = new Set(); db.error = '';
    batch.forEach((x, i) => {
      const res = r.results[i];
      if (res.ok) drop.add(x.id);
      else if (res.status === 409) db.error = 'Hay anotaciones sin enviar porque la partida no está en juego. Pedile al admin que la reabra.';
      else { drop.add(x.id); db.error = res.error; }
    });
    db.queue = db.queue.filter((x) => !drop.has(x.id));
    save('hc-queue', db.queue);
    if (key === me.key) take(r);
    again = drop.size > 0 && db.queue.length > 0;
  } catch (e) {
    if (e.status === 401) db.error = 'Hay anotaciones sin enviar porque el PIN cambió. Pedile ayuda al admin.';
  }
  db.sending = false;
  emit();
  if (again) flush();
}

// Acciones del admin: necesitan conexión y esperan la respuesta.
export async function admin(ops) {
  const r = await call({ ops });
  seq++;
  take(r);
  emit();
  const bad = r.results.find((x) => !x.ok);
  if (bad) throw new Error(bad.error);
  return r;
}
export async function createAdmin(pin) {
  const r = await call({ setupPin: pin }, null);
  seq++; setMe(pin, r.role); take(r); emit();
}
// Lo anotado sin señal con un PIN que cambió sale con el nuevo, si alcanza para esa línea.
function rekey(key, role, line) {
  db.queue.forEach((x) => { if (role === 'admin' || x.line === line) x.key = key; });
  save('hc-queue', db.queue);
}
export async function changePins(markers, pin) {
  await admin([{ type: 'pins', markers, admin: pin }]);
  seq++; setMe(pin, 'admin'); rekey(pin, 'admin'); emit(); flush();
}
export async function login(key, wanted) {
  const r = await call(null, key);
  // wanted: 'admin' o el número de línea.
  if (r.role !== 'admin' && r.line !== wanted) throw new Error(`Ese es el PIN de la línea ${r.line}.`);
  seq++; db.error = ''; setMe(key, r.role, r.line); rekey(key, r.role, r.line); take(r); emit(); flush();
}

const tick = () => { if (!document.hidden) { flush(); refresh(); } };
export function start() {
  tick();
  setInterval(tick, 8000);
  addEventListener('online', tick);
  document.addEventListener('visibilitychange', tick);
}
