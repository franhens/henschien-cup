import { compute, rel, strokes, HOLE_LD, HOLE_BA, MAX_GROSS } from './scoring.js';
import { db, me, view, onChange, record, admin, createAdmin, changePins, login, logout, start } from './sync.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const meters = (cm) => `${(cm / 100).toLocaleString('es-AR', { minimumFractionDigits: 2 })} m`;
const thru = (s) => (s.complete ? 'Terminó' : s.played ? `${s.played} hoyo${s.played > 1 ? 's' : ''}` : 'Sin salir');
const hcpText = (h) => (h < 0 ? `+${-h}` : h);
const linesOf = (s) => [...new Set(s.players.map((p) => p.line))].sort((a, b) => a - b);

const ui = { hole: null, holeKey: '', line: 0 };
const canScore = (line) => me.role === 'admin' || (me.role === 'score' && me.line === line);
const LINES = [1, 2, 3];
const TEE = { 1: '7:30', 2: '7:40', 3: '7:50' }; // horario de salida de cada línea
const tee = (l) => `<small class="tee">${TEE[l]} hs</small>`;
const TABS = [['medal', 'Medal'], ['lineas', 'Scores'], ['premios', 'Contest']];

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  home: icon('<path d="M3 11.5 12 4l9 7.5M5.5 9.8V20h13V9.8"/>'), list: icon('<path d="M4 6h3M4 12h3M4 18h3M11 6h9M11 12h9M11 18h9"/>'),
  ok: icon('<path d="m4.5 12.5 5 5 10-11"/>'), up: icon('<path d="M12 20V5M5.5 11.5 12 5l6.5 6.5"/>'),
  off: icon('<path d="M4 4l16 16M4.5 9.5A12 12 0 0 1 8 7.4M12 6.5a12 12 0 0 1 7.5 3M8 13.6a6 6 0 0 1 2.6-1.4M12 18h.01"/>'),
  out: icon('<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>'),
  pen: icon('<path d="M4 20l1-4L16.500 4.500l3 3L8 19z"/>'),
};
const homeLink = `<a href="#/" aria-label="Inicio">${I.home}</a>`;
const top = (t) => `<header class="top">${homeLink}<h1 class="title">${t}</h1></header>`;

/* ---------- Portada ---------- */
function cover(s) {
  return `<main class="cover">
  ${me.role ? `<div class="session"><span>Entraste como <b>${me.role === 'admin' ? 'admin' : `marker de la línea ${me.line}`}</b></span><button data-do="logout">${I.out}Salir</button></div>` : ''}
  <header><h1>Henschien <span>Cup</span></h1><p>1ra edición - Miramar Links<b>2026</b></p></header>
  <div class="doors">${offline()}<a class="btn go" href="#/medal">Ver leaderboard</a><a class="btn" href="#/marker">Marker</a><a class="btn primary" href="#/admin">Admin</a></div></main>`;
}

/* ---------- Leaderboard ---------- */
// Como en Golf GameBook: desde el leaderboard se entra a anotar por un botón chico con el hoyo que toca.
const openHole = (s, line) => {
  const ps = s.players.filter((p) => p.line === line);
  for (let h = 1; h <= 18; h++) if (ps.some((p) => !s.scores[p.id][h - 1])) return h;
  return 0;
};
function fab(s) {
  if (!me.role) return '';
  const h = me.line && s.phase === 'live' ? openHole(s, me.line) : 0;
  return `<a class="fab" href="#/marker${me.line ? `/${me.line}` : ''}">${I.pen}<span>Anotar${h ? `<small>Hoyo ${h}</small>` : ''}</span></a>`;
}
const offline = () => (db.online ? '' : `<p class="note warn">Sin conexión. Estás viendo los últimos datos que llegaron a este teléfono.</p>`);

function board(s, tab) {
  const c = compute(s);
  const body = !s.players.length ? '<div class="pad"><h2>Todavía no hay jugadores</h2><p>Cuando el admin arme las líneas, van a aparecer acá.</p></div>'
    : { medal: medalBoard, lineas: s.phase === 'setup' ? lineup : lineBoard, premios: prizeBoard }[tab](s, c);
  return `<nav class="tabs" aria-label="Resultados">${homeLink}${TABS.map(([k, t]) => `<a href="#/${k}" ${k === tab ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
  ${offline()}<main>${body}</main>${fab(s)}`;
}

function lineup(s) {
  return `<div class="pad lineup">${linesOf(s).map((l) => `<section class="line"><h3>Línea ${l}${tee(l)}</h3><ul class="plain">
    ${s.players.filter((p) => p.line === l).map((p) => `<li><b>${esc(p.name)}</b><span>Hcp ${hcpText(p.hcp)}</span></li>`).join('')}</ul></section>`).join('')}</div>`;
}

// Tarjetas por línea, de a 9 hoyos: entran en el ancho del celular sin deslizar.
function lineBoard(s, c) {
  const open = Object.fromEntries(linesOf(s).map((l) => [l, openHole(s, l)]));
  const half = ui.half ?? (Object.values(open).every((h) => h === 0 || h > 9) ? 1 : 0);
  const from = half * 9; const total = (k, hs) => hs.reduce((x, h) => x + (h[k] || 0), 0);
  return `<div class="seg" role="group" aria-label="Hoyos">
    <button data-do="half" data-v="0" aria-pressed="${!half}">Ida</button><button data-do="half" data-v="1" aria-pressed="${!!half}">Vuelta</button></div>
  ${linesOf(s).map((l) => {
    const ms = c.stats.filter((x) => x.p.line === l); const pars = s.course.par.slice(from, from + 9);
    const where = !open[l] ? 'Terminó' : ms.some((m) => m.played) ? `Hoyo ${open[l]}` : 'Sin salir';
    return `<section class="linecard"><header><h2>Línea ${l}${tee(l)}</h2><span>${where}</span></header>
    <table><thead><tr><th>Hoyo</th>${pars.map((_, i) => `<th class="${from + i + 1 === open[l] && ms.some((m) => m.played) ? 'now' : ''}">${from + i + 1}</th>`).join('')}<th>Tot</th></tr>
    <tr class="par"><th>Par</th>${pars.map((v) => `<td>${v}</td>`).join('')}<td>${pars.reduce((x, y) => x + y)}</td></tr></thead>
    <tbody>${ms.map((m) => { const hs = m.holes.slice(from, from + 9); return `<tr><th><button data-do="card" data-v="${m.p.id}" aria-label="Ver la tarjeta de ${esc(m.p.name)}"><b>${esc(m.p.name)}</b></button></th>${hs.map((h) => `<td>${h.gross ? `<span class="mk ${mark(h.gross - h.par)}">${h.gross}</span>` : '<i>·</i>'}</td>`).join('')}<td><b>${total('gross', hs) || ''}</b></td></tr>`; }).join('')}</tbody></table></section>`;
  }).join('')}
  <div class="key"><span><i class="mk eagle">2</i>Águila</span><span><i class="mk birdie">3</i>Birdie</span><span><i class="mk bogey">5</i>Bogey</span><span><i class="mk double">6</i>Doble o más</span></div>
  <p class="note">Tocá un jugador para ver su tarjeta completa, con el neto.</p>`;
}

function medalBoard(s, c) {
  return `<div class="ranking first"><div class="cols" aria-hidden="true"><span>Pos</span><span>Jugador</span><span>Neto</span><span>Par</span></div>
  <ol class="board">${c.medal.map((r) => `<li class="${r.pos === 1 ? 'lead' : ''}"><button data-do="card" data-v="${r.p.id}">
    <span class="pos">${r.pos ?? '–'}</span>
    <span class="who"><b>${esc(r.p.name)}</b><small>${thru(r)}, hcp ${hcpText(r.p.hcp)}</small></span>
    <span class="tot">${r.played ? r.net : ''}</span>
    <span class="rel ${r.played && r.netRel < 0 ? 'under' : ''}">${r.played ? rel(r.netRel) : '–'}</span></button></li>`).join('')}</ol></div>
  <section class="rules"><h2>Aclaraciones</h2><ul>
    <li><b>Sin lie mejorado.</b> La bola se juega como está.</li>
    <li><b>Máximo ${MAX_GROSS} golpes por hoyo.</b> Si llegás a ${MAX_GROSS}, levantá la pelota y anotá ${MAX_GROSS}.</li>
    <li><b>Bola perdida.</b> Dropeá en el medio del fairway, a la altura de donde se cree que está la bola, con 2 golpes de penalidad.</li>
    <li><b>Bola fuera de límites.</b> Si la encontrás afuera, no vuelvas a pegar desde el lugar anterior: para agilizar, dropeá en el medio del fairway, a la altura de donde salió, con 2 golpes de penalidad.</li>
    <li><b>Anotá siempre el gross.</b> Son los golpes reales: la app descuenta el handicap.</li>
    <li><b>Empate en el primer puesto.</b> Se define cuando todos terminan los 18 hoyos. Gana el mejor neto de la vuelta (hoyos 10 al 18). Si sigue el empate, el de los últimos 6 hoyos y después el de los últimos 3. Si siguen iguales, se juega un hoyo de desempate.</li></ul></section>`;
}

// Dibujos de los concursos: un solo color (blanco) con distintas transparencias sobre el fondo de la tarjeta.
const pine = (x, y, h) => `<path d="M${x} ${y - h}l${h * 0.3} ${h * 0.5}h-${h * 0.13}l${h * 0.22} ${h * 0.36}h-${h * 0.78}l${h * 0.22}-${h * 0.36}h-${h * 0.13}zM${x - h * 0.04} ${y - h * 0.15}h${h * 0.08}v${h * 0.15}h-${h * 0.08}z"/>`;
const scene = (d) => `<svg class="scene" viewBox="0 0 360 380" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${d}</svg>`;
const ART = {
  ld: scene(`<path opacity=".07" d="M0 238C60 214 110 226 170 218S300 206 360 226V380H0z"/><path opacity=".07" d="M0 250C90 240 250 240 360 248V380H0z"/>
    <g opacity=".17">${pine(22, 272, 62)}${pine(58, 262, 46)}${pine(92, 256, 34)}${pine(120, 252, 24)}${pine(342, 280, 70)}${pine(306, 266, 50)}${pine(276, 257, 34)}</g>
    <path opacity=".2" d="M34 380C96 330 196 322 184 288 178 270 206 262 212 248H240C244 262 226 270 240 288 268 322 262 346 304 380z"/>
    <path opacity=".12" d="M34 380C54 364 76 353 97 344H266C274 354 285 366 304 380zM147 322C165 313 178 304 184 294H244C251 304 257 313 260 322zM187 276C192 270 200 266 205 260H235C233 266 232 271 234 276z"/>
    <path opacity=".45" d="M128 302c10-9 34-9 38-1s-12 11-22 9-22-1-16-8zM262 288c8-6 26-5 28 1s-10 8-17 6-16-2-11-7z"/>
    <path class="fly" d="M150 344C146 214 208 176 225 256"/><path fill="none" stroke="#fff" stroke-width="2.500" d="M234 262v-34"/><path d="M234 228l17 6-17 6z"/><ellipse cx="225" cy="261" rx="9" ry="2.500" opacity=".35"/><circle cx="225" cy="258" r="3.500"/>
    <path opacity=".8" d="M144 357h12l-4 5v11h-4v-11z"/><circle cx="150" cy="349" r="8.500"/>`),
  ba: scene(`<path opacity=".07" d="M0 232C70 206 130 224 200 212S310 208 360 220V380H0z"/><path opacity=".07" d="M0 262C90 244 260 244 360 258V380H0z"/>
    <g opacity=".17">${pine(20, 268, 58)}${pine(54, 259, 42)}${pine(296, 260, 46)}${pine(332, 270, 64)}${pine(266, 253, 30)}</g>
    <ellipse cx="184" cy="318" rx="168" ry="50" opacity=".1"/><ellipse cx="184" cy="315" rx="140" ry="38" opacity=".2"/><path opacity=".1" d="M92 286C130 276 160 277 184 277L150 353C110 350 74 340 56 330zM232 279C262 282 296 292 312 303L262 347C240 351 214 353 196 353z"/>
    <path opacity=".45" d="M18 330c8-13 44-15 50-3s-12 17-28 15-28-3-22-12zM282 268c10-7 38-6 41 2s-14 10-25 8-22-4-16-10z"/>
    <path class="fly" d="M-6 318C40 214 120 208 150 312"/><path class="gap" d="M160 320L212 311"/>
    <ellipse cx="220" cy="310" rx="8" ry="3" opacity=".9"/><path fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" d="M220 309V206"/><path d="M221 206c14-6 22 6 40 0v26c-18 6-26-6-40 0z"/>
    <ellipse cx="152" cy="325" rx="10" ry="2.500" opacity=".3"/><circle cx="152" cy="319" r="6.500"/>`),
};
function prizeBoard(s, c) {
  const card = (k, title, hole, x, detail) => `<section class="contest ${k}">${ART[k]}<header><h2>${title}</h2><span>Hoyo ${hole}</span></header>
    <p class="big ${x.player ? '' : 'none'}">${x.player ? esc(x.player.name) : x.firm ? 'Desierto' : 'Todavía nadie'}</p>
    ${x.player ? `<p class="detail">${detail ? `<b>${detail}</b>` : ''}<span class="status">${x.firm ? `${I.ok}Definido` : 'Va ganando'}</span></p>` : ''}</section>`;
  return `<div class="contests">${card('ld', 'Long drive', HOLE_LD, c.ld)}${card('ba', 'Best approach', HOLE_BA, c.ba, c.ba.player && meters(c.ba.cm))}</div>`;
}

const mark = (d) => (d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 1 ? 'bogey' : d >= 2 ? 'double' : '');
function cardSheet(id) {
  const s = view(); const r = compute(s).stats.find((x) => x.p.id === id);
  if (!r) return '';
  const half = (a, title) => {
    const hs = r.holes.slice(a, a + 9); const t = (k) => hs.reduce((x, h) => x + (h[k] || 0), 0);
    return `<table class="card"><caption>${title}</caption><thead><tr><th>Hoyo</th><th>Par</th><th>Hcp</th><th>Golpes</th><th>Neto</th></tr></thead><tbody>
    ${hs.map((h) => `<tr><th>${h.n}</th><td>${h.par}</td><td>${h.si}</td><td><span class="mk ${h.gross ? mark(h.gross - h.par) : ''}">${h.gross ?? ''}</span>${h.st ? `<sup title="Golpes que recibe">${h.st > 0 ? '•'.repeat(h.st) : h.st}</sup>` : ''}</td><td>${h.net ?? ''}</td></tr>`).join('')}
    <tr class="sum"><th>Total</th><td>${t('par')}</td><td></td><td>${t('gross') || ''}</td><td>${t('gross') ? t('net') : ''}</td></tr></tbody></table>`;
  };
  return `<h2>${esc(r.p.name)}</h2><p>Handicap ${hcpText(r.p.hcp)}, línea ${r.p.line}. ${r.played ? `${r.gross} golpes, neto ${r.net} (${rel(r.netRel)}).` : 'Todavía no salió.'}</p>${half(0, 'Ida')}${half(9, 'Vuelta')}
  <p class="note">Cada punto al lado de los golpes es un golpe que recibe en ese hoyo.</p>`;
}

/* ---------- Anotar ---------- */
function pickLine(s) {
  return `${top('Marker')}<main class="pad"><p>Elegí tu línea. Cada una tiene su PIN y solo se puede anotar en la propia.</p>
  ${LINES.map((l) => `<a class="pick" href="#/marker/${l}"><b>Línea ${l}${tee(l)}</b><span>${s.players.filter((p) => p.line === l).map((p) => esc(p.name)).join(', ') || 'Todavía sin jugadores'}</span></a>`).join('')}</main>`;
}

function scoring(s, line) {
  const ps = s.players.filter((p) => p.line === line);
  const wrap = (x) => `<div class="bar"><a href="#/medal">${I.list}Leaderboard</a>${syncTag()}</div>${x}`;
  if (s.phase === 'setup') return wrap(`<main class="pad"><h2>La partida todavía no empezó</h2><p>Dejá esta pantalla abierta: cuando el admin toque “Comenzar”, vas a poder anotar acá.</p><ul class="plain line">${ps.map((p) => `<li><b>${esc(p.name)}</b><span>Hcp ${hcpText(p.hcp)}</span></li>`).join('')}</ul></main>`);
  if (!ps.length) return wrap('<main class="pad"><h2>Esta línea no tiene jugadores</h2><p>El admin los puede sumar.</p></main>');
  const full = (h) => ps.every((p) => s.scores[p.id][h - 1]);
  const key = `${s.gid}/${line}`;
  if (ui.holeKey !== key || !ui.hole) {
    ui.holeKey = key; ui.hole = 18;
    for (let h = 1; h <= 18; h++) if (!full(h)) { ui.hole = h; break; }
  }
  const h = ui.hole; const { par, si } = s.course; const c = compute(s);
  const locked = s.phase === 'done' && me.role !== 'admin';
  return wrap(`<main class="play">
  <div class="holehead"><button data-do="hole" data-v="${h === 1 ? 18 : h - 1}" aria-label="Hoyo anterior">‹</button>
    <div><h1>Hoyo ${h}</h1><p>Par ${par[h - 1]}, handicap ${si[h - 1]}</p></div>
    <button data-do="hole" data-v="${h === 18 ? 1 : h + 1}" aria-label="Hoyo siguiente">›</button></div>
  ${db.error ? `<p class="note warn">${esc(db.error)}</p>` : ''}${locked ? '<p class="note warn">La partida terminó. Para corregir algo, hablá con el admin.</p>' : ''}
  <ul class="plain entry">${ps.map((p) => {
    const g = s.scores[p.id][h - 1]; const st = strokes(p.hcp, si[h - 1]); const x = c.stats.find((q) => q.p.id === p.id); const ho = x.holes[h - 1];
    return `<li><button data-do="pad" data-v="${p.id}" aria-label="${g ? `Cambiar el score de ${esc(p.name)}: ${g}` : `Anotar a ${esc(p.name)}, recibe ${st}`}" ${locked ? 'disabled' : ''}><span class="who"><b>${esc(p.name)}</b><small>${st > 0 ? `Recibe ${st}` : st < 0 ? `Devuelve ${-st}` : 'No recibe'}, neto ${x.played ? rel(x.netRel) : 'E'}</small></span>
    <span class="res">${g ? `Neto ${ho.net}` : ''}</span><span class="box ${g ? '' : 'empty'}">${g || (st > 0 ? `−${st}` : st < 0 ? `+${-st}` : '0')}</span></button></li>`;
  }).join('')}</ul>
  ${h === HOLE_LD ? claimCard(s, c, 'ld', line, locked) : ''}${h === HOLE_BA ? claimCard(s, c, 'ba', line, locked) : ''}
  ${full(h) ? `<button class="btn primary" data-do="hole" data-v="${nextHole(s, ps, h)}">${ps.every((p) => s.scores[p.id].every(Boolean)) ? 'Tarjeta completa: ver el hoyo 1' : `Ir al hoyo ${nextHole(s, ps, h)}`}</button>` : ''}
  <div class="strip" aria-label="Todos los hoyos">${par.map((_, i) => `<button data-do="hole" data-v="${i + 1}" class="${full(i + 1) ? 'ok' : ''}" ${i + 1 === h ? 'aria-current="true"' : ''} aria-label="Hoyo ${i + 1}${full(i + 1) ? ', completo' : ''}">${i + 1}</button>`).join('')}</div></main>`);
}
const nextHole = (s, ps, h) => { for (let k = 1; k < 18; k++) { const n = ((h - 1 + k) % 18) + 1; if (!ps.every((p) => s.scores[p.id][n - 1])) return n; } return 1; };
const syncTag = () => (db.queue.length ? `<div class="sync wait">${I.up}<span>${db.queue.length} sin enviar</span></div>`
  : db.online ? `<div class="sync">${I.ok}<span>Guardado</span></div>` : `<div class="sync off">${I.off}<span>Sin señal</span></div>`);

function claimCard(s, c, type, line, locked) {
  const ld = type === 'ld'; const cur = ld ? c.ld : c.ba; const mine = s[type][line];
  const me = mine?.p && s.players.find((p) => p.id === mine.p);
  const mineText = !mine ? '' : me ? `Tu línea anotó a ${esc(me.name)}${ld ? '' : `, ${meters(mine.cm)}`}.` : 'Tu línea anotó que nadie lo superó.';
  return `<section class="claim"><h2>${ld ? 'Long drive' : 'Best approach'}</h2>
  <p>${cur.player ? `Va ganando <b>${esc(cur.player.name)}</b>${ld ? '' : ` con ${meters(cur.cm)}`}.` : 'Todavía no hay marca.'} ${mineText}</p>
  <p class="small">${ld ? 'Vale si la bola queda en el fairway. Muevan la estaca si la pasan.' : 'Vale con el tiro de salida y si la bola queda en el green.'}</p>
  <button class="btn" data-do="claim" data-v="${type}" ${locked ? 'disabled' : ''}>${mine ? 'Cambiar' : ld ? '¿Alguien superó la estaca?' : '¿Alguien quedó más cerca?'}</button></section>`;
}

const word = (g, par) => ({ '-3': 'Albatros', '-2': 'Águila', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Doble', 3: 'Triple' }[g - par] || '');
function padSheet(id) {
  const s = view(); const p = s.players.find((x) => x.id === id); const par = s.course.par[ui.hole - 1]; const g = s.scores[id][ui.hole - 1];
  return `<h2>${esc(p.name)}</h2><p>Hoyo ${ui.hole}, par ${par}. ¿Cuántos golpes hizo? El tope es ${MAX_GROSS}: si llega, levanta la pelota y se anota ${MAX_GROSS}.</p><div class="padgrid">
  ${Array.from({ length: MAX_GROSS }, (_, i) => i + 1).map((n) => `<button data-do="score" data-p="${id}" data-v="${n}" class="${n === par ? 'par' : ''}" aria-pressed="${n === g}"><b>${n}</b><small>${n === 1 ? 'Hoyo en 1' : n === MAX_GROSS ? 'Levantó' : word(n, par)}</small></button>`).join('')}</div>
  ${g ? `<button class="btn" data-do="score" data-p="${id}" data-v="0">Borrar este score</button>` : ''}`;
}
function claimSheet(type, line) {
  const s = view(); const ps = s.players.filter((p) => p.line === line); const ld = type === 'ld'; const m = s[type][line];
  return `<h2>${ld ? 'Long drive' : 'Best approach'}</h2><p>${ld ? '¿Quién de la línea pasó la estaca en el fairway?' : '¿Quién quedó más cerca de la bandera?'}</p>
  <form data-form="claim" data-type="${type}"><div class="opts">${ps.map((p) => `<label><input type="radio" name="p" value="${p.id}" ${m?.p === p.id ? 'checked' : ''} required><span>${esc(p.name)}</span></label>`).join('')}
  <label><input type="radio" name="p" value="" ${m && !m.p ? 'checked' : ''}><span>Nadie</span></label></div>
  ${ld ? '' : `<label>Distancia a la bandera, en metros<input name="cm" inputmode="decimal" placeholder="Ejemplo: 3,45" value="${m?.cm != null ? String(m.cm / 100).replace('.', ',') : ''}" autocomplete="off"></label>`}
  <p class="err" role="alert"></p><button class="btn primary">Guardar</button></form>`;
}

/* ---------- Organizador ---------- */
function pinForm(which) {
  const line = which === 'admin' ? 0 : which;
  const first = which === 'admin' && db.hasAdmin === false;
  return `${top(line ? `Línea ${line}` : 'Admin')}<main class="pad">${first
    ? `<p>Creá tu PIN. Con él armás todo: jugadores y líneas. Tiene que tener de 6 a 10 números.</p>
    <form data-form="newpin"><label>PIN<input name="pin" type="password" inputmode="numeric" minlength="6" maxlength="10" autocomplete="new-password" required></label>
    <label>Repetí el PIN<input name="pin2" type="password" inputmode="numeric" minlength="6" maxlength="10" autocomplete="new-password" required></label><p class="err" role="alert"></p><button class="btn primary">Crear PIN</button></form>`
    : `<p>${which === 'admin' ? 'Entrá para armar y manejar la copa.' : `Entrá con el PIN de la línea ${line} para anotar sus scores.`}</p>
    <form data-form="login" data-role="${which}"><label>PIN<input name="key" type="password" inputmode="numeric" maxlength="10" autocomplete="off" required></label><p class="err" role="alert"></p><button class="btn primary">Entrar</button></form>`}</main>`;
}
const siteLink = () => `${location.origin}/`;
function organizer(s) {
  const action = { setup: `<button class="btn go" data-do="phase" data-v="live" ${s.players.length ? '' : 'disabled'}>Comenzar la partida</button>`,
    live: '<button class="btn go" data-do="phase" data-v="done">Terminar la partida</button>', done: '<button class="btn" data-do="phase" data-v="live">Reabrir la partida</button>' }[s.phase];
  return `${top('Admin')}<main class="pad">
  <p class="status">${{ setup: 'Preparación: cargá los jugadores y comenzá cuando estén por salir.', live: 'La partida está en juego.', done: 'La partida terminó y los premios quedaron definidos.' }[s.phase]}</p>
  <div class="counts"><span>Jugadores <b>${s.players.length}</b></span></div>
  <button class="btn primary" data-do="player">Agregar jugador</button>
  ${linesOf(s).map((l) => `<section class="line"><h3>Línea ${l}${tee(l)}</h3><ul class="plain">${s.players.filter((p) => p.line === l).map((p) => `<li><button data-do="player" data-v="${p.id}"><b>${esc(p.name)}</b><span>Hcp ${hcpText(p.hcp)}</span><u>Editar</u></button></li>`).join('')}</ul>
    </section>`).join('')}
  <section class="line"><h3>Compartir</h3>
  <p>Es el mismo link para todos. Quien lo abre puede ver todo, sin PIN.${db.markerPins ? ` Los que anotan tocan Marker, eligen su línea y ponen su PIN: ${db.markerPins.map((p, i) => `línea ${i + 1}, <b>${p}</b>`).join('; ')}.` : ''}</p>
  <div class="row"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Henschien Cup en vivo: ${siteLink()}`)}">Mandar por WhatsApp</a><button class="btn" data-do="copy">Copiar link</button></div>
  <button class="btn" data-do="pins">Cambiar los PIN y cerrar sesiones</button></section>
  <section class="line"><h3>La partida</h3>${action}
  <button class="btn" data-do="course">Revisar la tarjeta de la cancha</button>
  ${s.phase !== 'setup' || Object.values(s.scores).some((r) => r.some(Boolean)) ? '<button class="btn danger" data-do="clear">Borrar resultados y volver a preparar</button>' : ''}</section></main>`;
}

// PIN sugeridos: seis números al azar, sin repetir.
function randomPins(n) {
  const out = new Set();
  while (out.size < n) out.add(String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)));
  return [...out];
}
function pinsSheet() {
  const sug = randomPins(LINES.length);
  return `<h2>Cambiar los PIN</h2><p>Al guardar se cierran todas las sesiones: cada marker vuelve a entrar con su PIN nuevo. Vos seguís adentro en este teléfono.</p>
  <form data-form="pins">${LINES.map((l, i) => `<label>PIN de la línea ${l}<input name="line" inputmode="numeric" maxlength="10" autocomplete="off" value="${sug[i]}" required></label>`).join('')}
  <p class="small">Son sugeridos, podés cambiarlos. De 6 a 10 números.</p>
  <label>Tu PIN nuevo de admin<input name="pin" type="password" inputmode="numeric" maxlength="10" autocomplete="new-password" required></label>
  <label>Repetí tu PIN nuevo<input name="pin2" type="password" inputmode="numeric" maxlength="10" autocomplete="new-password" required></label>
  ${db.envAdmin ? '<p class="note">El PIN de la variable ADMIN_PIN de Netlify sigue valiendo. Para anularlo, borrala en Netlify y volvé a publicar.</p>' : ''}
  <p class="err" role="alert"></p><button class="btn primary">Cambiar y cerrar sesiones</button></form>`;
}
function playerSheet(id) {
  const s = db.server; const p = s.players.find((x) => x.id === id);
  const next = p || { name: '', hcp: '', line: ui.lastLine || 1 };
  const radio = (n, v, label, on) => `<label><input type="radio" name="${n}" value="${v}" ${on ? 'checked' : ''} required><span>${label}</span></label>`;
  return `<h2>${p ? 'Editar jugador' : 'Agregar jugador'}</h2><form data-form="player" data-id="${p?.id || ''}">
  <label>Nombre<input name="name" maxlength="30" autocomplete="off" value="${esc(next.name)}" required></label>
  <label>Handicap de juego<input name="hcp" inputmode="numeric" autocomplete="off" value="${next.hcp}" required></label>
  <p class="small">El que le corresponde en Miramar, sin decimales.</p>
  <fieldset><legend>Línea</legend><div class="opts three">${LINES.map((n) => radio('line', n, n, n === next.line)).join('')}</div></fieldset>
  <p class="err" role="alert"></p><button class="btn primary">${p ? 'Guardar cambios' : 'Guardar jugador'}</button>
  ${p ? '<button type="button" class="btn danger" data-do="remove" data-v="' + p.id + '">Quitar jugador</button>' : ''}</form>`;
}
function courseSheet() {
  const { par, si } = db.server.course;
  return `<h2>Tarjeta de la cancha</h2><p>Comparala con la tarjeta oficial de Miramar Links. Los handicaps de los hoyos deciden dónde recibe golpes cada uno.</p><form data-form="course"><table class="card edit"><thead><tr><th>Hoyo</th><th>Par</th><th>Handicap</th></tr></thead><tbody>
  ${par.map((v, i) => `<tr><th>${i + 1}</th><td><input name="par" inputmode="numeric" value="${v}" aria-label="Par del hoyo ${i + 1}"></td><td><input name="si" inputmode="numeric" value="${si[i]}" aria-label="Handicap del hoyo ${i + 1}"></td></tr>`).join('')}</tbody></table><p class="err" role="alert"></p><button class="btn primary">Guardar tarjeta</button></form>`;
}
function confirmSheet(title, text, label, fn, danger) {
  ui.confirm = fn;
  openSheet(`<h2>${title}</h2><p>${text}</p><p class="err" role="alert"></p><button class="btn ${danger ? 'danger' : 'primary'}" data-do="yes">${label}</button><button class="btn" data-do="close">Cancelar</button>`);
}

/* ---------- Interacción ---------- */
let lastFocus = null;
function openSheet(html) {
  const fresh = !$('#sheet').innerHTML;
  if (!$('#sheet').innerHTML) lastFocus = document.activeElement?.dataset?.do ? { ...document.activeElement.dataset } : null;
  $('#sheet').innerHTML = `<div class="shade" data-do="close"></div><div class="panel${fresh ? ' enter' : ''}" role="dialog" aria-modal="true" tabindex="-1"><button class="x" data-do="close" aria-label="Cerrar">×</button>${html}</div>`;
  document.body.classList.add('locked'); $('#sheet .panel').focus({ preventScroll: true });
}
function closeSheet() {
  $('#sheet').innerHTML = ''; document.body.classList.remove('locked');
  if (lastFocus) [...document.querySelectorAll('#app [data-do]')].find((e) => e.dataset.do === lastFocus.do && e.dataset.v === lastFocus.v)?.focus({ preventScroll: true });
  lastFocus = null;
}
let tt; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2600); }
async function copy(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch { openSheet(`<h2>Copiá el link</h2><p class="link">${esc(text)}</p>`); } }

function route() {
  const a = location.hash.split('/')[1] || '';
  if (TABS.some(([k]) => k === a)) return { name: 'board', tab: a };
  const n = +location.hash.split('/')[2];
  if (a === 'marker') return { name: LINES.includes(n) ? 'line' : 'pick', line: n };
  if (a === 'admin') return { name: a };
  return { name: 'cover' };
}
let last = '';
function render() {
  const s = view(); const r = route(); let html;
  if (!s) html = `<main class="pad"><h1 class="title">Henschien Cup</h1><p>${db.online ? 'Cargando…' : 'Sin conexión. La app se abre sola cuando vuelva la señal.'}</p></main>`;
  else if (r.name === 'pick') html = pickLine(s);
  else if (r.name === 'line') { ui.line = r.line; html = canScore(r.line) ? scoring(s, r.line) : pinForm(r.line); }
  else if (r.name === 'admin') html = me.role === 'admin' ? organizer(s) : pinForm('admin');
  else html = r.name === 'board' ? board(s, r.tab) : cover(s);
  if (html === last) return;
  if ($('#app').contains(document.activeElement) && document.activeElement.matches('input') && last && ui.route === location.hash) { ui.stale = true; return; }
  const f = $('#app').contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
  last = html; ui.route = location.hash; $('#app').innerHTML = html;
  if (f?.do) [...document.querySelectorAll('#app [data-do]')].find((e) => e.dataset.do === f.do && e.dataset.v === f.v)?.focus({ preventScroll: true });
}
addEventListener('hashchange', () => { closeSheet(); render(); scrollTo(0, 0); });

const force = () => { document.activeElement?.blur?.(); render(); };
const actions = {
  half: (v) => { ui.half = +v; render(); },
  card: (v) => openSheet(cardSheet(v)), hole: (v) => { ui.hole = +v; render(); scrollTo(0, 0); },
  close: closeSheet, pad: (v) => openSheet(padSheet(v)),
  score(v, el) {
    const g = +v || null;
    record(ui.line, { type: 'score', p: el.dataset.p, hole: ui.hole, g });
    const s = view(); const next = g && s.players.filter((p) => p.line === ui.line).find((p) => !s.scores[p.id][ui.hole - 1]);
    // Cierra, deja ver el score anotado y abre el del jugador siguiente.
    closeSheet();
    if (next) { const { hole } = ui; const { line } = ui; ui.next = setTimeout(() => { if (route().name === 'line' && ui.hole === hole && ui.line === line && !$('#sheet').innerHTML) openSheet(padSheet(next.id)); }, 450); }
  },
  claim: (v) => openSheet(claimSheet(v, ui.line)),
  player: (v) => openSheet(playerSheet(v)), course: () => openSheet(courseSheet()), pins: () => openSheet(pinsSheet()),
  copy: () => copy(siteLink(), 'Link copiado'),
  remove(v) { const p = db.server.players.find((x) => x.id === v); confirmSheet(`¿Quitar a ${esc(p.name)}?`, 'También se borran los scores que tenga cargados.', 'Quitar jugador', () => admin([{ type: 'removePlayer', id: v }]), true); },
  phase(v) {
    const s = view(); const from = s.phase;
    if (from === 'done') return confirmSheet('¿Reabrir la partida?', 'Las líneas van a poder anotar de nuevo.', 'Reabrir la partida', () => admin([{ type: 'phase', phase: v }]));
    if (v === 'live') return confirmSheet('¿Comenzar la partida?', `${s.players.length} jugadores en ${linesOf(s).length} línea${linesOf(s).length > 1 ? 's' : ''}. Desde ahora cada línea puede anotar y el leaderboard queda en vivo.`, 'Comenzar la partida', () => admin([{ type: 'phase', phase: v }]));
    const miss = compute(s).stats.filter((x) => !x.complete).map((x) => esc(x.p.name));
    confirmSheet('¿Terminar la partida?', miss.length ? `Les faltan hoyos a ${miss.join(', ')}: si terminás ahora, no compiten por la medal.` : 'Todas las tarjetas están completas. Los premios quedan definidos.', 'Terminar la partida', () => admin([{ type: 'phase', phase: v }]));
  },
  clear: () => confirmSheet('¿Borrar todos los resultados?', 'Se borran los scores, el long drive y el best approach. No se puede deshacer. Los jugadores y las líneas quedan como están.', 'Borrar resultados', () => admin([{ type: 'clear' }]), true),
  logout: () => confirmSheet('¿Salir?', 'Para volver a entrar vas a necesitar el PIN.', 'Salir', async () => { logout(); location.hash = '#/'; }),
  async yes(_, el) { el.disabled = true; try { await ui.confirm(); closeSheet(); } catch (e) { el.disabled = false; $('#sheet .err').textContent = e.message; } },
};
document.addEventListener('click', (e) => { clearTimeout(ui.next); const el = e.target.closest('[data-do]'); if (el) actions[el.dataset.do](el.dataset.v, el); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
document.addEventListener('focusout', () => setTimeout(() => { if (ui.stale && !document.activeElement?.matches('input')) { ui.stale = false; render(); } }, 200));

const forms = {
  async newpin(d) {
    if (!/^\d{6,10}$/.test(d.get('pin'))) throw new Error('El PIN tiene que tener entre 6 y 10 números.');
    if (d.get('pin') !== d.get('pin2')) throw new Error('Los dos PIN no coinciden.');
    await createAdmin(d.get('pin')); force();
  },
  async pins(d) {
    const pins = d.getAll('line').map((p) => p.trim()); const pin = d.get('pin');
    if (![...pins, pin].every((p) => /^\d{6,10}$/.test(p))) throw new Error('Cada PIN tiene que tener entre 6 y 10 números.');
    if (pin !== d.get('pin2')) throw new Error('Los dos PIN de admin no coinciden.');
    await changePins(pins, pin); closeSheet(); toast('PIN cambiados');
  },
  async login(d, f) { await login(d.get('key').trim(), +f.dataset.role || 'admin'); force(); },
  async player(d, f) {
    const raw = d.get('hcp').trim();
    if (!/^[-+]?\d+$/.test(raw)) throw new Error('El handicap va sin decimales, por ejemplo 18.');
    const hcp = raw[0] === '+' ? -raw.slice(1) : +raw; // "+2" es un handicap plus
    const player = { name: d.get('name'), hcp: hcp || 0, line: +d.get('line') };
    if (f.dataset.id) player.id = f.dataset.id;
    await admin([{ type: 'player', player }]);
    ui.lastLine = player.line; toast(`${player.name.trim()} guardado`);
    if (player.id) closeSheet(); else { openSheet(playerSheet()); $('#sheet [name=name]').focus(); }
  },
  async course(d) {
    const si = d.getAll('si').map(Number); const dup = si.find((v, i) => si.indexOf(v) !== i);
    if (dup) throw new Error(`El handicap ${dup} está repetido. Cada número del 1 al 18 va una sola vez.`);
    await admin([{ type: 'course', course: { par: d.getAll('par').map(Number), si } }]); closeSheet(); toast('Tarjeta guardada');
  },
  async claim(d, f) {
    const p = d.get('p') || null; const op = { type: f.dataset.type, p };
    if (op.type === 'ba' && p) {
      const m = Number(d.get('cm').trim().replace(',', '.'));
      if (!d.get('cm').trim() || !(m >= 0 && m <= 100)) throw new Error('Escribí la distancia en metros, por ejemplo 3,45.');
      op.cm = Math.round(m * 100);
    }
    record(ui.line, op); closeSheet();
  },
};
document.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target; const btn = $('button:not([type=button])', f); const err = $('.err', f);
  err.textContent = ''; btn.disabled = true;
  try { await forms[f.dataset.form](new FormData(f), f); } catch (x) { err.textContent = x.message; }
  btn.disabled = false;
});

onChange(render);
render(); start();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
