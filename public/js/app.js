import { compute, rel, num, strokes, TEAMS, TEAM_NAME, HOLE_LD, HOLE_BA, BONUS, MAX_GROSS } from './scoring.js';
import { db, me, view, onChange, record, admin, createAdmin, login, logout, start } from './sync.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const names = (a) => a.map((s) => esc(s.p.name)).join(' y ');
const chip = (t) => `<i class="chip ${t}" title="${TEAM_NAME[t]}"><span class="sr">${TEAM_NAME[t]}</span></i>`;
const meters = (cm) => `${(cm / 100).toLocaleString('es-AR', { minimumFractionDigits: 2 })} m`;
const thru = (s) => (s.complete ? 'Terminó' : s.played ? `${s.played} hoyo${s.played > 1 ? 's' : ''}` : 'Sin salir');
const hcpText = (h) => (h < 0 ? `+${-h}` : h);
const linesOf = (s) => [...new Set(s.players.map((p) => p.line))].sort((a, b) => a - b);

const ui = { tab: 'medal', mode: 'net', hole: null, holeKey: '', line: 0 };
try { ui.line = +localStorage.getItem('hc-line') || 0; } catch { /* sin almacenamiento */ }
const setLine = (l) => { ui.line = l; try { localStorage.setItem('hc-line', l); } catch { /* sin almacenamiento */ } };
const canScore = () => me.role === 'admin' || me.role === 'score';
const ROLE = { admin: 'organizador', score: 'anotador', view: 'veedor' };

/* ---------- Tablero ---------- */
function hero(s) {
  const st = { setup: 'Domingo 27 de diciembre, Miramar Links', live: 'En juego en Miramar Links', done: 'Resultado final' }[s.phase];
  return `<header class="hero"><h1>Henschien <span>Cup</span></h1><p class="${s.phase}">${st}</p></header>`;
}
const nav = (on) => {
  const links = [['home', '#/', 'Tablero'], ...(canScore() ? [['score', '#/anotar', 'Anotar']] : []), ...(me.role === 'admin' ? [['admin', '#/organizador', 'Organizar']] : [])];
  return `<p class="note session">Entraste como ${ROLE[me.role]}. <button data-do="logout">Salir</button></p>
  ${links.length > 1 ? `<nav class="nav" aria-label="Principal">${links.map(([k, h, t]) => `<a href="${h}" ${on === k ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav>` : ''}`;
};
const offline = () => (db.online ? '' : `<p class="note warn">Sin conexión. Estás viendo los últimos datos que llegaron a este teléfono.</p>`);

function home(s) {
  const c = compute(s);
  if (s.phase === 'setup') return hero(s) + offline() + lineup(s) + nav('home');
  const tabs = [['medal', 'Medal'], ['teams', 'Equipos'], ['lines', 'Líneas'], ['prizes', 'Premios']];
  const body = { medal: medalBoard, teams: teamBoard, lines: lineBoard, prizes: prizeBoard }[ui.tab](s, c);
  return `${hero(s)}${offline()}
  <div class="tabs" role="tablist">${tabs.map(([k, t]) => `<button role="tab" aria-selected="${ui.tab === k}" data-do="tab" data-v="${k}">${t}</button>`).join('')}</div>
  <main>${body}</main>${nav('home')}`;
}

function lineup(s) {
  if (!s.players.length) return `<main class="pad"><h2>Todavía no hay jugadores</h2><p>Cuando el organizador arme las líneas, van a aparecer acá. El tablero en vivo arranca con la partida.</p></main>`;
  return `<main class="pad"><h2>Las líneas</h2>${linesOf(s).map((l) => `<section class="line"><h3>Línea ${l}</h3><ul class="plain">
    ${s.players.filter((p) => p.line === l).map((p) => `<li>${chip(p.team)}<b>${esc(p.name)}</b><span>Hcp ${hcpText(p.hcp)}</span></li>`).join('')}</ul></section>`).join('')}</main>`;
}

function lineBoard(s, c) {
  return linesOf(s).map((l) => {
    const ms = c.stats.filter((x) => x.p.line === l);
    const open = Array.from({ length: 18 }, (_, i) => i).find((i) => ms.some((m) => !m.holes[i].gross));
    const where = open === undefined ? 'Terminó' : ms.some((m) => m.played) ? `Juega el hoyo ${open + 1}` : 'Todavía no salió';
    return `<section class="linecard"><header><h2>Línea ${l}</h2><span>${where}</span></header>
    <div class="grid"><table><thead><tr><th>Hoyo</th>${s.course.par.map((_, i) => `<th>${i + 1}</th>`).join('')}<th>Gross</th><th>Neto</th><th>Pts</th></tr></thead>
    <tbody><tr class="par"><th>Par</th>${s.course.par.map((v) => `<td>${v}</td>`).join('')}<td>${s.course.par.reduce((x, y) => x + y)}</td><td></td><td></td></tr>
    ${ms.map((m) => `<tr><th><button data-do="card" data-v="${m.p.id}">${chip(m.p.team)}${esc(m.p.name)}</button></th>${m.holes.map((h) => `<td>${h.gross ? `<span class="mk ${mark(h.gross - h.par)}">${h.gross}</span>` : ''}</td>`).join('')}<td><b>${m.played ? m.gross : ''}</b></td><td><b>${m.played ? m.net : ''}</b></td><td><b>${m.played ? num(m.pts) : ''}</b></td></tr>`).join('')}</tbody></table></div></section>`;
  }).join('') + '<p class="note">Deslizá cada tarjeta para ver los 18 hoyos. Tocá un jugador para ver su detalle.</p>';
}

function medalBoard(s, c) {
  const net = ui.mode === 'net';
  const list = net ? c.medal : c.gross;
  const key = net ? 'netRel' : 'grossRel';
  return `<div class="seg" role="group" aria-label="Tipo de resultado">
    <button data-do="mode" data-v="net" aria-pressed="${net}">Neto</button><button data-do="mode" data-v="gross" aria-pressed="${!net}">Gross</button></div>
  <ol class="board">${list.map((r) => `<li class="${r.pos === 1 ? 'lead' : ''}"><button data-do="card" data-v="${r.p.id}">
    <span class="pos">${r.pos ?? '–'}</span>
    <span class="who"><b>${esc(r.p.name)}</b><small>${chip(r.p.team)}${thru(r)}, hcp ${hcpText(r.p.hcp)}</small></span>
    <span class="tot">${r.played ? (net ? r.net : r.gross) : ''}</span>
    <span class="rel ${r.played && r[key] < 0 ? 'under' : ''}">${r.played ? rel(r[key]) : '–'}</span></button></li>`).join('')}</ol>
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
  const sides = TEAMS.map((id) => c.teams.find((t) => t.id === id)).filter(Boolean);
  return `<section class="duel ${c.anyScore && (!tie || won) ? a.id : 'tie'}"><div>${head}</div>
  <dl>${sides.map((t) => `<div class="${t.id}"><dt>${TEAM_NAME[t.id]}</dt><dd>${num(t.total)}</dd></div>`).join('')}</dl></section>`;
}

function teamBoard(s, c) {
  const adj = c.teams.some((t) => t.factor !== 1);
  const label = { ld: 'Long drive', ba: 'Best approach' };
  const firm = { ld: c.ld.firm, ba: c.ba.firm };
  return `${duel(c)}<div class="teams">${c.teams.map((t) => `<section class="team ${t.id}">
    <header><h2>${TEAM_NAME[t.id]}</h2></header>
    <ul class="plain">${t.members.map((m) => `<li><button data-do="card" data-v="${m.p.id}"><b>${esc(m.p.name)}</b><span>${thru(m)}</span><em>${num(m.pts)}</em></button></li>`).join('')}
    ${t.factor !== 1 ? `<li class="extra"><b>Ajuste por jugar con ${t.members.length}</b><em>${t.adjusted - t.raw >= 0 ? '+' : ''}${num(t.adjusted - t.raw)}</em></li>` : ''}
    ${t.bonus.map((b) => `<li class="extra"><b>${label[b]}</b><span>${firm[b] ? '' : 'provisorio'}</span><em>+${BONUS}</em></li>`).join('')}</ul></section>`).join('')}</div>
  <p class="note">Puntos netos por hoyo: águila 3, birdie 2, par 1, bogey 0, doble o más −1.${adj ? ` Los equipos con menos jugadores se llevan a su equivalente de ${c.size}.` : ''}</p>`;
}

function teamDetail(c) {
  const [a, b] = c.teams;
  if (!b) return pts(a.total);
  const d = a.total - b.total; const score = `${num(a.total)} a ${num(b.total)}`;
  return Math.abs(d) < 1e-9 ? `Igualados ${score}` : `Por ${pts(d)}, ${score}`;
}
function prizeBoard(s, c) {
  const state = (firm) => (firm ? 'Definido' : 'Va ganando');
  const none = 'Todavía nadie';
  const rows = [
    ['Medal', names(c.medalLead), c.medalLead[0] && `Neto ${c.medalLead[0].net} (${rel(c.medalLead[0].netRel)})`, c.finished],
    ['Equipo', c.teamLead.map((t) => TEAM_NAME[t.id]).join(' y '), c.teamLead[0] && teamDetail(c), c.finished],
    ['Mejor gross', names(c.grossLead), c.grossLead[0] && `Gross ${c.grossLead[0].gross} (${rel(c.grossLead[0].grossRel)})`, c.finished],
    [`Long drive, hoyo ${HOLE_LD}`, c.ld.player && esc(c.ld.player.name), c.ld.player && `${BONUS} puntos para ${TEAM_NAME[c.ld.player.team]}`, c.ld.firm],
    [`Best approach, hoyo ${HOLE_BA}`, c.ba.player && esc(c.ba.player.name), c.ba.player && `${meters(c.ba.cm)}, ${BONUS} puntos para ${TEAM_NAME[c.ba.player.team]}`, c.ba.firm],
  ];
  return `<ul class="prizes plain">${rows.map(([t, who, d, firm]) => `<li class="${firm && who ? 'firm' : ''}"><h2>${t}</h2><p class="big">${who || (firm ? 'Desierto' : none)}</p>${who ? `<p>${d}</p><span class="tag">${state(firm)}</span>` : ''}</li>`).join('')}</ul>
  <p class="note">Quien gana la medal no se lleva también el mejor gross: pasa al siguiente. Los empates se definen por los últimos 9, 6, 3 y el hoyo 18.</p>`;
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
  return `<main class="pad top"><h1 class="serif">Anotar</h1>${s.players.length ? `<p>¿Qué línea vas a anotar? Este teléfono la recuerda.</p>
  ${linesOf(s).map((l) => `<button class="pick" data-do="line" data-v="${l}"><b>Línea ${l}</b><span>${s.players.filter((p) => p.line === l).map((p) => esc(p.name)).join(', ')}</span></button>`).join('')}` : '<p>Todavía no hay líneas armadas. Cuando el organizador cargue los jugadores, vas a poder elegir la tuya acá.</p>'}</main>${nav('score')}`;
}

function scoring(s, line) {
  const ps = s.players.filter((p) => p.line === line);
  const wrap = (x) => `<div class="bar"><a href="#/">Tablero</a><button data-do="line" data-v="0">Línea ${line} <u>Cambiar</u></button>${syncTag()}</div>${x}`;
  if (s.phase === 'setup') return wrap(`<main class="pad"><h2>La partida todavía no empezó</h2><p>Dejá esta pantalla abierta: cuando el organizador toque “Comenzar”, vas a poder anotar acá.</p><ul class="plain line">${ps.map((p) => `<li>${chip(p.team)}<b>${esc(p.name)}</b><span>Hcp ${hcpText(p.hcp)}</span></li>`).join('')}</ul></main>`);
  if (!ps.length) return wrap('<main class="pad"><h2>Esta línea no tiene jugadores</h2><p>El organizador los puede sumar desde Organizar.</p></main>');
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
  ${db.error ? `<p class="note warn">${esc(db.error)}</p>` : ''}${locked ? '<p class="note warn">La partida terminó. Para corregir algo, hablá con el organizador.</p>' : ''}
  <ul class="plain entry">${ps.map((p) => {
    const g = s.scores[p.id][h - 1]; const st = strokes(p.hcp, si[h - 1]); const x = c.stats.find((q) => q.p.id === p.id); const ho = x.holes[h - 1];
    return `<li><button data-do="pad" data-v="${p.id}" ${locked ? 'disabled' : ''}><span class="who"><b>${esc(p.name)}</b><small>${chip(p.team)}${st > 0 ? `Recibe ${st}` : st < 0 ? `Devuelve ${-st}` : 'No recibe'}, neto ${x.played ? rel(x.netRel) : 'E'}</small></span>
    <span class="res">${g ? `Neto ${ho.net}<br>${ho.pts > 0 ? '+' : ''}${num(ho.pts)} pt${Math.abs(ho.pts) === 1 ? '' : 's'}` : ''}</span><span class="box ${g ? '' : 'empty'}">${g || 'Anotar'}</span></button></li>`;
  }).join('')}</ul>
  ${h === HOLE_LD ? claimCard(s, c, 'ld', line, locked) : ''}${h === HOLE_BA ? claimCard(s, c, 'ba', line, locked) : ''}
  ${full(h) ? `<button class="btn primary" data-do="hole" data-v="${nextHole(s, ps, h)}">${ps.every((p) => s.scores[p.id].every(Boolean)) ? 'Tarjeta completa: ver el hoyo 1' : `Ir al hoyo ${nextHole(s, ps, h)}`}</button>` : ''}
  <div class="strip" aria-label="Todos los hoyos">${par.map((_, i) => `<button data-do="hole" data-v="${i + 1}" class="${full(i + 1) ? 'ok' : ''}" ${i + 1 === h ? 'aria-current="true"' : ''} aria-label="Hoyo ${i + 1}${full(i + 1) ? ', completo' : ''}">${i + 1}</button>`).join('')}</div></main>`);
}
const nextHole = (s, ps, h) => { for (let k = 1; k < 18; k++) { const n = ((h - 1 + k) % 18) + 1; if (!ps.every((p) => s.scores[p.id][n - 1])) return n; } return 1; };
const syncTag = () => (db.queue.length ? `<span class="sync wait">${db.queue.length} sin enviar</span>` : `<span class="sync">${db.online ? 'Guardado' : 'Sin señal'}</span>`);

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
function entry() {
  const first = db.hasAdmin === false;
  const form = db.hasAdmin === null && !db.online ? '<p>Hace falta conexión para entrar por primera vez.</p>' : first
    ? `<h2>Creá tu PIN de organizador</h2><p>Con este PIN armás todo: jugadores, líneas y equipos. Tiene que tener de 6 a 10 números. Anotalo en un lugar seguro.</p>
    <form data-form="newpin"><label>PIN<input name="pin" type="password" inputmode="numeric" minlength="6" maxlength="10" autocomplete="new-password" required></label>
    <label>Repetí el PIN<input name="pin2" type="password" inputmode="numeric" minlength="6" maxlength="10" autocomplete="new-password" required></label><p class="err" role="alert"></p><button class="btn primary">Crear PIN</button></form>`
    : `<p>El link que te mandaron ya trae tu clave. Si no lo tenés a mano, escribila acá.</p>
    <form data-form="login"><label>Tu clave<input name="key" type="password" inputmode="numeric" maxlength="10" autocomplete="current-password" required></label><p class="err" role="alert">${esc(db.error)}</p><button class="btn primary">Entrar</button></form>`;
  return `<header class="hero"><h1>Henschien <span>Cup</span></h1><p>Domingo 27 de diciembre, Miramar Links</p></header><main class="pad">${form}</main>`;
}
const keyLink = (k) => `${location.origin}/#/entrar/${k}`;
function accessCard(title, text, key, msg) {
  return `<div class="access"><h4>${title}</h4><p class="small">${text} Clave: <b>${key}</b></p><div class="row"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`${msg} ${keyLink(key)}`)}">Mandar por WhatsApp</a><button class="btn" data-do="copy" data-v="${key}">Copiar link</button></div></div>`;
}
function organizer(s) {
  if (!db.keys) return `<main class="pad top"><h1 class="serif">Organizar</h1><p>${db.online ? 'Entrando…' : 'Para organizar hace falta conexión.'}</p></main>${nav('admin')}`;
  const count = TEAMS.map((t) => [t, s.players.filter((p) => p.team === t).length]);
  const max = Math.max(...count.map((x) => x[1])); const small = count.filter(([, n]) => n && n < max);
  const action = { setup: `<button class="btn go" data-do="phase" data-v="live" ${s.players.length ? '' : 'disabled'}>Comenzar la partida</button>`,
    live: '<button class="btn go" data-do="phase" data-v="done">Terminar la partida</button>', done: '<button class="btn" data-do="phase" data-v="live">Reabrir la partida</button>' }[s.phase];
  return `<main class="pad top"><h1 class="serif">Organizar</h1>
  <p class="status">${{ setup: 'Preparación: cargá los jugadores y comenzá cuando estén por salir.', live: 'La partida está en juego.', done: 'La partida terminó y los premios quedaron definidos.' }[s.phase]}</p>
  <div class="counts">${count.map(([t, n]) => `<span>${chip(t)}${TEAM_NAME[t]} <b>${n}</b></span>`).join('')}<span>Total <b>${s.players.length}</b></span></div>
  ${small.length ? `<p class="note">${small.map(([t, n]) => `${TEAM_NAME[t]} tiene ${n}`).join(' y ')}: sus puntos se llevan al equivalente de ${max} jugadores.</p>` : ''}
  <button class="btn primary" data-do="player">Agregar jugador</button>
  ${linesOf(s).map((l) => `<section class="line"><h3>Línea ${l}</h3><ul class="plain">${s.players.filter((p) => p.line === l).map((p) => `<li><button data-do="player" data-v="${p.id}">${chip(p.team)}<b>${esc(p.name)}</b><span>Hcp ${hcpText(p.hcp)}</span><u>Editar</u></button></li>`).join('')}</ul>
    </section>`).join('')}
  <section class="line"><h3>Accesos</h3>
  ${accessCard('Anotadores', 'Eligen su línea y cargan los scores. No pueden cambiar jugadores ni equipos.', db.keys.score, 'Henschien Cup. Para anotar los scores de tu línea, entrá acá:')}
  ${accessCard('Veedores', 'Ven líneas, tarjetas y posiciones. No pueden modificar nada.', db.keys.view, 'Seguí la Henschien Cup en vivo:')}
  <p class="small">Tu PIN de organizador no se comparte.</p></section>
  <section class="line"><h3>La partida</h3>${action}
  <button class="btn" data-do="course">Revisar la tarjeta de la cancha</button>
  ${s.phase !== 'setup' || Object.values(s.scores).some((r) => r.some(Boolean)) ? '<button class="btn danger" data-do="clear">Borrar resultados y volver a preparar</button>' : ''}</section></main>${nav('admin')}`;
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
  <fieldset><legend>Línea</legend><div class="opts six">${[1, 2, 3, 4, 5, 6].map((n) => radio('line', n, n, n === next.line)).join('')}</div></fieldset>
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
  if (!$('#sheet').innerHTML) lastFocus = document.activeElement?.dataset?.do ? { ...document.activeElement.dataset } : null;
  $('#sheet').innerHTML = `<div class="shade" data-do="close"></div><div class="panel" role="dialog" aria-modal="true" tabindex="-1"><button class="x" data-do="close" aria-label="Cerrar">×</button>${html}</div>`;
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
  const [, a, b] = location.hash.split('/');
  if (a === 'entrar' && b) return { name: 'enter', key: b };
  if (!me.role) return { name: 'entry' };
  if (a === 'anotar' && canScore()) return { name: 'score' };
  if (a === 'organizador' && me.role === 'admin') return { name: 'admin' };
  return { name: 'home' };
}
let last = '';
function render() {
  const s = view(); const r = route(); let html;
  const wait = (t) => `<main class="pad top"><h1 class="serif">Henschien Cup</h1><p>${t}</p></main>`;
  if (r.name === 'enter') html = wait(db.online ? 'Entrando…' : 'Hace falta conexión para entrar por primera vez. Se abre sola cuando vuelva la señal.');
  else if (r.name === 'entry') html = db.hasAdmin === null && db.online ? wait('Cargando…') : entry();
  else if (!s) html = wait(db.online ? 'Cargando…' : 'Sin conexión. La app se abre sola cuando vuelva la señal.');
  else if (r.name === 'score') html = ui.line && (linesOf(s).includes(ui.line) || !s.players.length) && s.players.length ? scoring(s, ui.line) : pickLine(s);
  else html = r.name === 'admin' ? organizer(s) : home(s);
  if (html === last) return;
  if ($('#app').contains(document.activeElement) && document.activeElement.matches('input') && last && ui.route === location.hash) { ui.stale = true; return; }
  const f = $('#app').contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
  last = html; ui.route = location.hash; $('#app').innerHTML = html;
  if (f?.do) [...document.querySelectorAll('#app [data-do]')].find((e) => e.dataset.do === f.do && e.dataset.v === f.v)?.focus({ preventScroll: true });
}
// Entrar con un link que trae la clave.
let entering = false;
async function enter() {
  const r = route();
  if (r.name !== 'enter' || entering) return;
  entering = true;
  if (me.role === 'admin') { location.replace('#/'); toast('Ya estás como organizador'); } // no pierde su acceso al probar un link
  else {
    try { location.replace(await login(r.key) === 'score' ? '#/anotar' : '#/'); }
    catch (e) { if (e.status) { db.error = e.message; location.replace('#/'); } }
  }
  entering = false; render();
}
addEventListener('hashchange', () => { closeSheet(); render(); scrollTo(0, 0); enter(); });

const force = () => { document.activeElement?.blur?.(); render(); };
const actions = {
  tab: (v) => { ui.tab = v; render(); }, mode: (v) => { ui.mode = v; render(); },
  card: (v) => openSheet(cardSheet(v)), hole: (v) => { ui.hole = +v; render(); scrollTo(0, 0); },
  close: closeSheet, pad: (v) => openSheet(padSheet(v)),
  score(v, el) {
    const g = +v || null;
    record(ui.line, { type: 'score', p: el.dataset.p, hole: ui.hole, g });
    const s = view(); const next = g && s.players.filter((p) => p.line === ui.line).find((p) => !s.scores[p.id][ui.hole - 1]);
    if (next) openSheet(padSheet(next.id)); else closeSheet();
  },
  claim: (v) => openSheet(claimSheet(v, ui.line)),
  player: (v) => openSheet(playerSheet(v)), course: () => openSheet(courseSheet()),
  copy: (v) => copy(keyLink(v), 'Link copiado'),
  line: (v) => { setLine(+v); ui.hole = null; render(); scrollTo(0, 0); },
  remove(v) { const p = db.server.players.find((x) => x.id === v); confirmSheet(`¿Quitar a ${esc(p.name)}?`, 'También se borran los scores que tenga cargados.', 'Quitar jugador', () => admin([{ type: 'removePlayer', id: v }]), true); },
  phase(v) {
    const s = view(); const from = s.phase;
    if (from === 'done') return confirmSheet('¿Reabrir la partida?', 'Las líneas van a poder anotar de nuevo.', 'Reabrir la partida', () => admin([{ type: 'phase', phase: v }]));
    if (v === 'live') return confirmSheet('¿Comenzar la partida?', `${s.players.length} jugadores en ${linesOf(s).length} línea${linesOf(s).length > 1 ? 's' : ''}. Desde ahora cada línea puede anotar y el tablero queda en vivo.`, 'Comenzar la partida', () => admin([{ type: 'phase', phase: v }]));
    const miss = compute(s).stats.filter((x) => !x.complete).map((x) => esc(x.p.name));
    confirmSheet('¿Terminar la partida?', miss.length ? `Les faltan hoyos a ${miss.join(', ')}: si terminás ahora, no compiten por medal ni mejor gross.` : 'Todas las tarjetas están completas. Los premios quedan definidos.', 'Terminar la partida', () => admin([{ type: 'phase', phase: v }]));
  },
  clear: () => confirmSheet('¿Borrar todos los resultados?', 'Se borran los scores, el long drive y el best approach. No se puede deshacer. Los jugadores, las líneas y los equipos quedan como están.', 'Borrar resultados', () => admin([{ type: 'clear' }]), true),
  logout: () => confirmSheet('¿Salir?', 'Para volver a entrar vas a necesitar tu link o tu clave.', 'Salir', async () => { db.error = ''; logout(); location.hash = '#/'; }),
  async yes(_, el) { el.disabled = true; try { await ui.confirm(); closeSheet(); } catch (e) { el.disabled = false; $('#sheet .err').textContent = e.message; } },
};
document.addEventListener('click', (e) => { const el = e.target.closest('[data-do]'); if (el) actions[el.dataset.do](el.dataset.v, el); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
document.addEventListener('focusout', () => setTimeout(() => { if (ui.stale && !document.activeElement?.matches('input')) { ui.stale = false; render(); } }, 200));

const forms = {
  async newpin(d) {
    if (!/^\d{6,10}$/.test(d.get('pin'))) throw new Error('El PIN tiene que tener entre 6 y 10 números.');
    if (d.get('pin') !== d.get('pin2')) throw new Error('Los dos PIN no coinciden.');
    await createAdmin(d.get('pin')); force(); location.hash = '#/organizador';
  },
  async login(d) { const role = await login(d.get('key').trim()); force(); location.hash = { admin: '#/organizador', score: '#/anotar', view: '#/' }[role]; },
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

onChange(() => { render(); if (db.online) enter(); });
render(); start(); enter();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
