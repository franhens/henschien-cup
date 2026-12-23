// Estado compartido, cola de anotaciones sin enviar y actualización en vivo.
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

export const db = { server: load('hc-state', null), queue: load('hc-queue', []), online: true, sending: false, codes: null, error: '' };
export const auth = {
  get pin() { return load('hc-pin', null); }, set pin(v) { save('hc-pin', v); },
};
const subs = new Set();
export const onChange = (f) => subs.add(f);
const emit = () => subs.forEach((f) => f());

async function call(body) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch('/api', body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal } : { signal: ctl.signal, cache: 'no-store' });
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
function take(s) { db.server = s; save('hc-state', s); }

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
  const n = ++seq;
  try {
    const s = await call();
    if (n === seq && !db.sending) take(s); // descarta respuestas viejas
  } catch { /* se ve en el indicador */ }
  emit();
}

// Anota ya en pantalla y manda en segundo plano.
export function record(who, line, op) {
  op = { ...op, gid: db.server.gid, t: Date.now() };
  if (who.pin) op.line = line;
  const cell = (x) => `${x.op.type}/${x.line}/${x.op.p && x.op.type === 'score' ? x.op.p : ''}/${x.op.hole ?? ''}`;
  const item = { who, line, op, id: Math.random().toString(36).slice(2) };
  db.queue = [...db.queue.filter((x) => cell(x) !== cell(item)), item];
  save('hc-queue', db.queue);
  emit();
  flush();
}

export async function flush() {
  if (db.sending || !db.queue.length) return;
  db.sending = true;
  const who = db.queue[0].who;
  const batch = db.queue.filter((x) => JSON.stringify(x.who) === JSON.stringify(who)).slice(0, 200);
  let again = false;
  try {
    const r = await call({ auth: who, ops: batch.map((x) => x.op) });
    seq++;
    const drop = new Set(); db.error = '';
    batch.forEach((x, i) => {
      const res = r.results[i];
      if (res.ok) drop.add(x.id);
      else if (res.status === 409) db.error = 'Hay anotaciones sin enviar porque la partida no está en juego. Pedile al organizador que la reabra.';
      else { drop.add(x.id); db.error = res.error; }
    });
    db.queue = db.queue.filter((x) => !drop.has(x.id));
    save('hc-queue', db.queue);
    take(r.state);
    again = drop.size > 0 && db.queue.length > 0;
  } catch (e) {
    if (e.status === 401) db.error = 'El código de la línea ya no sirve. Pedile el link nuevo al organizador.';
  }
  db.sending = false;
  emit();
  if (again) flush();
}

// Acciones del organizador: necesitan conexión y esperan la respuesta.
export async function admin(ops, pin = auth.pin) {
  const r = await call({ auth: { pin }, ops });
  seq++;
  take(r.state); db.codes = r.codes;
  emit();
  const bad = r.results.find((x) => !x.ok);
  if (bad) throw new Error(bad.error);
  return r;
}
export async function createAdmin(pin) {
  const r = await call({ setupPin: pin });
  seq++; take(r.state); db.codes = r.codes; auth.pin = pin; emit();
}
export async function checkCode(code) {
  const r = await call({ auth: { code }, ops: [] });
  seq++; take(r.state); emit();
  return r.who.line;
}

const tick = () => { if (!document.hidden) { flush(); refresh(); } };
export function start() {
  tick();
  setInterval(tick, 8000);
  addEventListener('online', tick);
  document.addEventListener('visibilitychange', tick);
}
