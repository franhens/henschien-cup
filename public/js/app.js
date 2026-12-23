import { compute, rel, num, strokes, TEAMS, TEAM_NAME, HOLE_LD, HOLE_BA, BONUS, MAX_GROSS } from './scoring.js';
import { db, me, view, onChange, record, admin, createAdmin, login, logout, start } from './sync.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const names = (a) => a.map((s) => esc(s.p.name)).join(' / ');
const chip = (t) => `<i class="chip ${t}" title="${TEAM_NAME[t]}"><span class="sr">${TEAM_NAME[t]}</span></i>`;
const meters = (cm) => `${(cm / 100).toLocaleString('es-AR', { minimumFractionDigits: 2 })} m`;
const thru = (s) => (s.complete ? 'Terminó' : s.played ? `${s.played} hoyo${s.played > 1 ? 's' : ''}` : 'Sin salir');
const hcpText = (h) => (h < 0 ? `+${-h}` : h);
const linesOf = (s) => [...new Set(s.players.map((p) => p.line))].sort((a, b) => a - b);

const ui = { mode: 'net', hole: null, holeKey: '', line: 0 };
const canScore = (line) => me.role === 'admin' || (me.role === 'score' && me.line === line);
const LINES = [1, 2, 3];
const TABS = [['medal', 'Medal'], ['equipos', 'Ryder'], ['lineas', 'Scores'], ['premios', 'Winners']];

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  home: icon('<path d="M3 11.5 12 4l9 7.5M5.5 9.8V20h13V9.8"/>'), list: icon('<path d="M4 6h3M4 12h3M4 18h3M11 6h9M11 12h9M11 18h9"/>'),
  ok: icon('<path d="m4.5 12.5 5 5 10-11"/>'), up: icon('<path d="M12 20V5M5.5 11.5 12 5l6.5 6.5"/>'),
  off: icon('<path d="M4 4l16 16M4.5 9.5A12 12 0 0 1 8 7.4M12 6.5a12 12 0 0 1 7.5 3M8 13.6a6 6 0 0 1 2.6-1.4M12 18h.01"/>'),
  out: icon('<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>'),
  cup: icon('<path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H4v1.500A3.500 3.500 0 0 0 7.500 11M17 6h3v1.500a3.500 3.500 0 0 1-3.500 3.500M12 15v5M8.500 20h7"/>'),
  medal: icon('<circle cx="12" cy="15" r="5"/><path d="M8.500 11 6 4M15.500 11 18 4M10 4l2 5 2-5"/>'), flag: icon('<path d="M7 21V3l10 4-10 4M4 21h9"/>'),
  drive: icon('<path d="M3 18C7 8 13 6 20 7M16 3.500 20.500 7 17 11"/><circle cx="4" cy="19" r="1.500"/>'), pin: icon('<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.01"/>'),
  pen: icon('<path d="M4 20l1-4L16.500 4.500l3 3L8 19z"/>'),
};
const homeLink = `<a href="#/" aria-label="Inicio">${I.home}</a>`;
const top = (t) => `<header class="top">${homeLink}<h1 class="title">${t}</h1></header>`;

/* ---------- Portada ---------- */
function cover(s) {
  const when = { setup: 'Domingo 27 de diciembre, Miramar Links', live: 'En juego en Miramar Links', done: 'Resultado final' }[s.phase];
  return `<main class="cover">
  ${me.role ? `<div class="session"><span>Entraste como <b>${me.role === 'admin' ? 'admin' : `marker de la línea ${me.line}`}</b></span><button data-do="logout">${I.out}Salir</button></div>` : ''}
  <header><h1>Henschien <span>Cup</span></h1><p>${when}</p></header>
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
    : { medal: medalBoard, equipos: teamBoard, lineas: s.phase === 'setup' ? lineup : lineBoard, premios: prizeBoard }[tab](s, c);
  return `<nav class="tabs" aria-label="Resultados">${homeLink}${TABS.map(([k, t]) => `<a href="#/${k}" ${k === tab ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
  ${offline()}<main>${body}</main>${fab(s)}`;
}

function lineup(s) {
  return `<div class="pad lineup">${linesOf(s).map((l) => `<section class="line"><h3>Línea ${l}</h3><ul class="plain">
    ${s.players.filter((p) => p.line === l).map((p) => `<li>${chip(p.team)}<b>${esc(p.name)}</b><span>Hcp ${hcpText(p.hcp)}</span></li>`).join('')}</ul></section>`).join('')}</div>`;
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
    return `<section class="linecard"><header><h2>Línea ${l}</h2><span>${where}</span></header>
    <table><thead><tr><th>Hoyo</th>${pars.map((_, i) => `<th class="${from + i + 1 === open[l] && ms.some((m) => m.played) ? 'now' : ''}">${from + i + 1}</th>`).join('')}<th>Tot</th></tr>
    <tr class="par"><th>Par</th>${pars.map((v) => `<td>${v}</td>`).join('')}<td>${pars.reduce((x, y) => x + y)}</td></tr></thead>
    <tbody>${ms.map((m) => { const hs = m.holes.slice(from, from + 9); return `<tr><th><button data-do="card" data-v="${m.p.id}" aria-label="Ver la tarjeta de ${esc(m.p.name)}">${chip(m.p.team)}<b>${esc(m.p.name)}</b></button></th>${hs.map((h) => `<td>${h.gross ? `<span class="mk ${mark(h.gross - h.par)}">${h.gross}</span>` : '<i>·</i>'}</td>`).join('')}<td><b>${total('gross', hs) || ''}</b></td></tr>`; }).join('')}</tbody></table></section>`;
  }).join('')}
  <div class="key"><span><i class="mk eagle">2</i>Águila</span><span><i class="mk birdie">3</i>Birdie</span><span><i class="mk bogey">5</i>Bogey</span><span><i class="mk double">6</i>Doble o más</span></div>
  <p class="note">Tocá un jugador para ver su tarjeta completa, con neto y puntos.</p>`;
}

function medalBoard(s, c) {
  const net = ui.mode === 'net';
  const list = net ? c.medal : c.gross;
  const key = net ? 'netRel' : 'grossRel';
  return `<div class="seg" role="group" aria-label="Tipo de resultado">
    <button data-do="mode" data-v="net" aria-pressed="${net}">Neto</button><button data-do="mode" data-v="gross" aria-pressed="${!net}">Gross</button></div>
  <div class="ranking"><div class="cols" aria-hidden="true"><span>Pos</span><span>Jugador</span><span>${net ? 'Neto' : 'Gross'}</span><span>Par</span></div>
  <ol class="board">${list.map((r) => `<li class="${r.pos === 1 ? 'lead' : ''}"><button data-do="card" data-v="${r.p.id}">
    <span class="pos">${r.pos ?? '–'}</span>
    <span class="who"><b>${esc(r.p.name)}</b><small>${chip(r.p.team)}${thru(r)}, hcp ${hcpText(r.p.hcp)}</small></span>
    <span class="tot">${r.played ? (net ? r.net : r.gross) : ''}</span>
    <span class="rel ${r.played && r[key] < 0 ? 'under' : ''}">${r.played ? rel(r[key]) : '–'}</span></button></li>`).join('')}</ol></div>
  <p class="note">${net ? 'Resultado contra el par con el handicap descontado hoyo a hoyo.' : 'Golpes reales contra el par, sin handicap.'} Tocá un jugador para ver su tarjeta.</p>`;
}

const pts = (n) => `${num(n)} punto${Math.abs(n - 1) < 1e-9 ? '' : 's'}`;
// La diferencia primero, para que nadie tenga que restar.
function duel(c) {
  const [a, b] = c.teams;
  if (!b) return '';
  const d = a.total - b.total; const tie = Math.abs(d) < 1e-9; const A = TEAM_NAME[a.id]; const B = TEAM_NAME[b.id];
  const won = c.finished && c.teamLead.length === 1;
  const head = !c.anyScore ? '<b>Todavía no hay puntos</b>'
    : tie ? (won ? `<span>Empate en puntos</span><b>Gana ${A}</b><p>Se definió por los últimos hoyos.</p>` : `<b>${c.finished ? 'Empate' : 'Empatados'}</b>${c.finished ? '' : '<p>El próximo punto pasa al frente.</p>'}`)
      : `<span>${A} ${c.finished ? 'ganó' : 'va ganando'} por</span><b>${pts(d)}</b>${c.finished ? '' : `<p>${B} necesita ${pts(d)} para empatar.</p>`}`;
  return `<section class="duel ${c.anyScore && (!tie || won) ? a.id : 'tie'}">${head}</section>`;
}

function teamBoard(s, c) {
  const adj = c.teams.some((t) => t.factor !== 1);
  const label = { ld: 'Long drive', ba: 'Best approach' };
  const firm = { ld: c.ld.firm, ba: c.ba.firm };
  const row = (name, note, val) => `<li class="extra"><span><b>${name}</b>${note ? `<small>${note}</small>` : ''}</span><em>${val}</em></li>`;
  return `${duel(c)}<div class="teams">${TEAMS.map((id) => c.teams.find((t) => t.id === id)).filter(Boolean).map((t) => `<section class="team ${t.id}">
    <header><h2>${TEAM_NAME[t.id]}</h2><strong>${num(t.total)}</strong></header>
    <ul class="plain">${t.members.map((m) => `<li><button data-do="card" data-v="${m.p.id}"><span><b>${esc(m.p.name)}</b><small>${thru(m)}</small></span><em>${num(m.pts)}</em></button></li>`).join('')}
    ${t.factor !== 1 ? row('Ajuste', `por ser ${t.members.length}`, `${t.adjusted - t.raw >= 0 ? '+' : ''}${num(t.adjusted - t.raw)}`) : ''}
    ${t.bonus.map((b) => row(label[b], firm[b] ? '' : 'provisorio', `+${BONUS}`)).join('')}</ul></section>`).join('')}</div>
  <p class="note">Puntos netos por hoyo: águila 3, birdie 2, par 1, bogey 0, doble o más −1.${adj ? ` Los equipos con menos jugadores se llevan a su equivalente de ${c.size}.` : ''}</p>`;
}

function teamDetail(c) {
  const [a, b] = c.teams;
  if (!b) return pts(a.total);
  const d = a.total - b.total; const score = `${num(a.total)} a ${num(b.total)}`;
  return Math.abs(d) < 1e-9 ? `Igualados ${score}` : `Por ${pts(d)}<br>${score}`;
}
function prizeBoard(s, c) {
  const status = (firm, who) => `<span class="status ${firm ? 'firm' : ''}">${firm ? `${I.ok}Definido` : who.includes(' / ') ? 'Van ganando' : 'Va ganando'}</span>`;
  const card = (cls, ic, title, who, detail, firm) => `<section class="prize ${cls}"><header>${ic}<h2>${title}</h2></header>
    <p class="big ${who ? '' : 'none'}">${who || (firm ? 'Desierto' : 'Todavía nadie')}</p>${who ? `<p class="detail">${detail}</p>${status(firm, who)}` : ''}</section>`;
  const m = c.medalLead[0]; const g = c.grossLead[0]; const t = c.teamLead[0];
  const teamWho = c.teamLead.length > 1 ? (c.finished ? 'Empate' : 'Empatados') : t ? TEAM_NAME[t.id] : '';
  return `<div class="prizes">
  ${card(`wide ${c.medalLead.length > 1 ? 'many' : ''}`, I.medal, 'Medal', names(c.medalLead), m && `Neto ${m.net} (${rel(m.netRel)})`, c.finished)}
  ${card('', I.cup, 'Ryder', teamWho && (c.teamLead.length === 1 ? chip(t.id) : '') + teamWho, t && teamDetail(c), c.finished)}
  ${card('', I.flag, 'Mejor gross', names(c.grossLead), g && `Gross ${g.gross} (${rel(g.grossRel)})`, c.finished)}
  ${card('', I.drive, `Long drive<small>Hoyo ${HOLE_LD}</small>`, c.ld.player && esc(c.ld.player.name), c.ld.player && `+${BONUS} para ${TEAM_NAME[c.ld.player.team]}`, c.ld.firm)}
  ${card('', I.pin, `Best approach<small>Hoyo ${HOLE_BA}</small>`, c.ba.player && esc(c.ba.player.name), c.ba.player && `${meters(c.ba.cm)}<br>+${BONUS} para ${TEAM_NAME[c.ba.player.team]}`, c.ba.firm)}</div>`;
}

const mark = (d) => (d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 1 ? 'bogey' : d >= 2 ? 'double' : '');
function cardSheet(id) {
  const s = view(); const r = compute(s).stats.find((x) => x.p.id === id);
  if (!r) return '';
  const half = (a, title) => {
    const hs = r.holes.slice(a, a + 9); const t = (k) => hs.reduce((x, h) => x + (h[k] || 0), 0);
    return `<table class="card"><caption>${title}</caption><thead><tr><th>Hoyo</th><th>Par</th><th>Hcp</th><th>Gross</th><th>Neto</th><th>Pts</th></tr></thead><tbody>
    ${hs.map((h) => `<tr><th>${h.n}</th><td>${h.par}</td><td>${h.si}</td><td><span class="mk ${h.gross ? mark(h.gross - h.par) : ''}">${h.gross ?? ''}</span>${h.st ? `<sup title="Golpes que recibe">${h.st > 0 ? '•'.repeat(h.st) : h.st}</sup>` : ''}</td><td>${h.net ?? ''}</td><td>${h.pts == null ? '' : num(h.pts)}</td></tr>`).join('')}
    <tr class="sum"><th>Total</th><td>${t('par')}</td><td></td><td>${t('gross') || ''}</td><td>${t('gross') ? t('net') : ''}</td><td>${t('gross') ? num(t('pts')) : ''}</td></tr></tbody></table>`;
  };
  return `<h2>${chip(r.p.team)}${esc(r.p.name)}</h2><p>Handicap ${hcpText(r.p.hcp)}, línea ${r.p.line}. ${r.played ? `Gross ${r.gross} (${rel(r.grossRel)}), neto ${r.net} (${rel(r.netRel)}), ${num(r.pts)} puntos.` : 'Todavía no salió.'}</p>${half(0, 'Ida')}${half(9, 'Vuelta')}
  <p class="note">Cada punto al lado del gross es un golpe que recibe en ese hoyo.</p>`;
}

/* ---------- Anotar ---------- */
function pickLine(s) {
  return `${top('Marker')}<main class="pad"><p>Elegí tu línea. Cada una tiene su PIN y solo se puede anotar en la propia.</p>
  ${LINES.map((l) => `<a class="pick" href="#/marker/${l}"><b>Línea ${l}</b><span>${s.players.filter((p) => p.line === l).map((p) => esc(p.name)).join(', ') || 'Todavía sin jugadores'}</span></a>`).join('')}</main>`;
}

function scoring(s, line) {
  const ps = s.players.filter((p) => p.line === line);
  const wrap = (x) => `<div class="bar"><a href="#/medal">${I.list}Leaderboard</a>${syncTag()}</div>${x}`;
  if (s.phase === 'setup') return wrap(`<main class="pad"><h2>La partida todavía no empezó</h2><p>Dejá esta pantalla abierta: cuando el admin toque “Comenzar”, vas a poder anotar acá.</p><ul class="plain line">${ps.map((p) => `<li>${chip(p.team)}<b>${esc(p.name)}</b><span>Hcp ${hcpText(p.hcp)}</span></li>`).join('')}</ul></main>`);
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
    return `<li><button data-do="pad" data-v="${p.id}" aria-label="${g ? `Cambiar el score de ${esc(p.name)}: ${g}` : `Anotar a ${esc(p.name)}, recibe ${st}`}" ${locked ? 'disabled' : ''}><span class="who"><b>${esc(p.name)}</b><small>${chip(p.team)}${st > 0 ? `Recibe ${st}` : st < 0 ? `Devuelve ${-st}` : 'No recibe'}, neto ${x.played ? rel(x.netRel) : 'E'}</small></span>
    <span class="res">${g ? `Neto ${ho.net}<br>${ho.pts > 0 ? '+' : ''}${num(ho.pts)} pt${Math.abs(ho.pts) === 1 ? '' : 's'}` : ''}</span><span class="box ${g ? '' : 'empty'}">${g || (st > 0 ? `−${st}` : st < 0 ? `+${-st}` : '0')}</span></button></li>`;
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
  return `<h2>${chip(p.team)}${esc(p.name)}</h2><p>Hoyo ${ui.hole}, par ${par}. ¿Cuántos golpes hizo?</p><div class="padgrid">
  ${Array.from({ length: MAX_GROSS }, (_, i) => i + 1).map((n) => `<button data-do="score" data-p="${id}" data-v="${n}" class="${n === par ? 'par' : ''}" aria-pressed="${n === g}"><b>${n}</b><small>${n === 1 ? 'Hoyo en 1' : n === MAX_GROSS ? 'Levantó' : word(n, par)}</small></button>`).join('')}</div>
  ${g ? `<button class="btn" data-do="score" data-p="${id}" data-v="0">Borrar este score</button>` : ''}`;
}
function claimSheet(type, line) {
  const s = view(); const ps = s.players.filter((p) => p.line === line); const ld = type === 'ld'; const m = s[type][line];
  return `<h2>${ld ? 'Long drive' : 'Best approach'}</h2><p>${ld ? '¿Quién de la línea pasó la estaca en el fairway?' : '¿Quién quedó más cerca de la bandera?'}</p>
  <form data-form="claim" data-type="${type}"><div class="opts">${ps.map((p) => `<label><input type="radio" name="p" value="${p.id}" ${m?.p === p.id ? 'checked' : ''} required><span>${chip(p.team)}${esc(p.name)}</span></label>`).join('')}
  <label><input type="radio" name="p" value="" ${m && !m.p ? 'checked' : ''}><span>Nadie</span></label></div>
  ${ld ? '' : `<label>Distancia a la bandera, en metros<input name="cm" inputmode="decimal" placeholder="Ejemplo: 3,45" value="${m?.cm != null ? String(m.cm / 100).replace('.', ',') : ''}" autocomplete="off"></label>`}
  <p class="err" role="alert"></p><button class="btn primary">Guardar</button></form>`;
}

/* ---------- Organizador ---------- */
function pinForm(which) {
  const line = which === 'admin' ? 0 : which;
  const first = which === 'admin' && db.hasAdmin === false;
  return `${top(line ? `Línea ${line}` : 'Admin')}<main class="pad">${first
    ? `<p>Creá tu PIN. Con él armás todo: jugadores, líneas y equipos. Tiene que tener de 6 a 10 números.</p>
    <form data-form="newpin"><label>PIN<input name="pin" type="password" inputmode="numeric" minlength="6" maxlength="10" autocomplete="new-password" required></label>
    <label>Repetí el PIN<input name="pin2" type="password" inputmode="numeric" minlength="6" maxlength="10" autocomplete="new-password" required></label><p class="err" role="alert"></p><button class="btn primary">Crear PIN</button></form>`
    : `<p>${which === 'admin' ? 'Entrá para armar y manejar la copa.' : `Entrá con el PIN de la línea ${line} para anotar sus scores.`}</p>
    <form data-form="login" data-role="${which}"><label>PIN<input name="key" type="password" inputmode="numeric" maxlength="10" autocomplete="off" required></label><p class="err" role="alert"></p><button class="btn primary">Entrar</button></form>`}</main>`;
}
const siteLink = () => `${location.origin}/`;
function organizer(s) {
  const count = TEAMS.map((t) => [t, s.players.filter((p) => p.team === t).length]);
  const max = Math.max(...count.map((x) => x[1])); const small = count.filter(([, n]) => n && n < max);
  const action = { setup: `<button class="btn go" data-do="phase" data-v="live" ${s.players.length ? '' : 'disabled'}>Comenzar la partida</button>`,
    live: '<button class="btn go" data-do="phase" data-v="done">Terminar la partida</button>', done: '<button class="btn" data-do="phase" data-v="live">Reabrir la partida</button>' }[s.phase];
  return `${top('Admin')}<main class="pad">
  <p class="status">${{ setup: 'Preparación: cargá los jugadores y comenzá cuando estén por salir.', live: 'La partida está en juego.', done: 'La partida terminó y los premios quedaron definidos.' }[s.phase]}</p>
  <div class="counts">${count.map(([t, n]) => `<span>${chip(t)}${TEAM_NAME[t]} <b>${n}</b></span>`).join('')}<span>Total <b>${s.players.length}</b></span></div>
  ${small.length ? `<p class="note">${small.map(([t, n]) => `${TEAM_NAME[t]} tiene ${n}`).join(' y ')}: sus puntos se llevan al equivalente de ${max} jugadores.</p>` : ''}
  <button class="btn primary" data-do="player">Agregar jugador</button>
  ${linesOf(s).map((l) => `<section class="line"><h3>Línea ${l}</h3><ul class="plain">${s.players.filter((p) => p.line === l).map((p) => `<li><button data-do="player" data-v="${p.id}">${chip(p.team)}<b>${esc(p.name)}</b><span>Hcp ${hcpText(p.hcp)}</span><u>Editar</u></button></li>`).join('')}</ul>
    </section>`).join('')}
  <section class="line"><h3>Compartir</h3>
  <p>Es el mismo link para todos. Quien lo abre puede ver todo, sin PIN.${db.markerPins ? ` Los que anotan tocan Marker, eligen su línea y ponen su PIN: ${db.markerPins.map((p, i) => `línea ${i + 1}, <b>${p}</b>`).join('; ')}.` : ''}</p>
  <div class="row"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Henschien Cup en vivo: ${siteLink()}`)}">Mandar por WhatsApp</a><button class="btn" data-do="copy">Copiar link</button></div></section>
  <section class="line"><h3>La partida</h3>${action}
  <button class="btn" data-do="course">Revisar la tarjeta de la cancha</button>
  ${s.phase !== 'setup' || Object.values(s.scores).some((r) => r.some(Boolean)) ? '<button class="btn danger" data-do="clear">Borrar resultados y volver a preparar</button>' : ''}</section></main>`;
}

function playerSheet(id) {
  const s = db.server; const p = s.players.find((x) => x.id === id);
  const size = (t) => s.players.filter((x) => x.team === t).length;
  const next = p || { name: '', hcp: '', line: ui.lastLine || 1, team: TEAMS.reduce((a, t) => (size(t) < size(a) ? t : a)) };
  const radio = (n, v, label, on) => `<label><input type="radio" name="${n}" value="${v}" ${on ? 'checked' : ''} required><span>${label}</span></label>`;
  return `<h2>${p ? 'Editar jugador' : 'Agregar jugador'}</h2><form data-form="player" data-id="${p?.id || ''}">
  <label>Nombre<input name="name" maxlength="30" autocomplete="off" value="${esc(next.name)}" required></label>
  <label>Handicap de juego<input name="hcp" inputmode="numeric" autocomplete="off" value="${next.hcp}" required></label>
  <p class="small">El que le corresponde en Miramar, sin decimales.</p>
  <fieldset><legend>Línea</legend><div class="opts three">${LINES.map((n) => radio('line', n, n, n === next.line)).join('')}</div></fieldset>
  <fieldset><legend>Equipo</legend><div class="opts two">${TEAMS.map((t) => radio('team', t, chip(t) + TEAM_NAME[t], t === next.team)).join('')}</div></fieldset>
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
  mode: (v) => { ui.mode = v; render(); }, half: (v) => { ui.half = +v; render(); },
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
  player: (v) => openSheet(playerSheet(v)), course: () => openSheet(courseSheet()),
  copy: () => copy(siteLink(), 'Link copiado'),
  remove(v) { const p = db.server.players.find((x) => x.id === v); confirmSheet(`¿Quitar a ${esc(p.name)}?`, 'También se borran los scores que tenga cargados.', 'Quitar jugador', () => admin([{ type: 'removePlayer', id: v }]), true); },
  phase(v) {
    const s = view(); const from = s.phase;
    if (from === 'done') return confirmSheet('¿Reabrir la partida?', 'Las líneas van a poder anotar de nuevo.', 'Reabrir la partida', () => admin([{ type: 'phase', phase: v }]));
    if (v === 'live') return confirmSheet('¿Comenzar la partida?', `${s.players.length} jugadores en ${linesOf(s).length} línea${linesOf(s).length > 1 ? 's' : ''}. Desde ahora cada línea puede anotar y el leaderboard queda en vivo.`, 'Comenzar la partida', () => admin([{ type: 'phase', phase: v }]));
    const miss = compute(s).stats.filter((x) => !x.complete).map((x) => esc(x.p.name));
    confirmSheet('¿Terminar la partida?', miss.length ? `Les faltan hoyos a ${miss.join(', ')}: si terminás ahora, no compiten por medal ni mejor gross.` : 'Todas las tarjetas están completas. Los premios quedan definidos.', 'Terminar la partida', () => admin([{ type: 'phase', phase: v }]));
  },
  clear: () => confirmSheet('¿Borrar todos los resultados?', 'Se borran los scores, el long drive y el best approach. No se puede deshacer. Los jugadores, las líneas y los equipos quedan como están.', 'Borrar resultados', () => admin([{ type: 'clear' }]), true),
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
  async login(d, f) { await login(d.get('key').trim(), +f.dataset.role || 'admin'); force(); },
  async player(d, f) {
    const raw = d.get('hcp').trim();
    if (!/^[-+]?\d+$/.test(raw)) throw new Error('El handicap va sin decimales, por ejemplo 18.');
    const hcp = raw[0] === '+' ? -raw.slice(1) : +raw; // "+2" es un handicap plus
    const player = { name: d.get('name'), hcp: hcp || 0, line: +d.get('line'), team: d.get('team') };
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
