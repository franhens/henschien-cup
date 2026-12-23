// Todo el reglamento de la Henschien Cup vive en este archivo.
export const MAX_GROSS = 12;
export const HOLE_LD = 5;
export const HOLE_BA = 16;
export const BONUS = 2;
export const TEAMS = ['azul', 'blanco', 'rojo'];
export const TEAM_NAME = { azul: 'Azul', blanco: 'Blanco', rojo: 'Rojo' };

// Golpes que recibe un jugador en un hoyo según su handicap de juego.
export function strokes(hcp, si) {
  if (hcp >= 0) return Math.floor(hcp / 18) + (si <= hcp % 18 ? 1 : 0);
  const n = -hcp; // handicap "plus": devuelve golpes, empezando por el hoyo más fácil
  return -(Math.floor(n / 18) + (si > 18 - (n % 18) ? 1 : 0));
}

// Águila neta 3, birdie 2, par 1, bogey 0, doble o más -1.
export const points = (net, par) => Math.max(-1, 1 - (net - par));

const sum = (a) => a.reduce((x, y) => x + y, 0);

export function playerStats(p, state) {
  const { par, si } = state.course;
  const g = state.scores[p.id] || [];
  const holes = [];
  for (let i = 0; i < 18; i++) {
    const st = strokes(p.hcp, si[i]);
    const gross = g[i] || null;
    const net = gross ? gross - st : null;
    holes.push({ n: i + 1, par: par[i], si: si[i], st, gross, net, pts: gross ? points(net, par[i]) : null });
  }
  const done = holes.filter((h) => h.gross);
  return {
    p, holes,
    played: done.length,
    complete: done.length === 18,
    gross: sum(done.map((h) => h.gross)),
    net: sum(done.map((h) => h.net)),
    netRel: sum(done.map((h) => h.net - h.par)),
    grossRel: sum(done.map((h) => h.gross - h.par)),
    pts: sum(done.map((h) => h.pts)),
  };
}

// Desempate: últimos 9, 6, 3 y el 18.
const LAST = [9, 6, 3, 1];
const tail = (s, n, key) => sum(s.holes.slice(18 - n).map((h) => h[key]));

function rank(list, cmp) {
  list.sort(cmp);
  list.forEach((x, i) => { x.pos = i && cmp(list[i - 1], x) === 0 ? list[i - 1].pos : i + 1; });
  return list;
}

function rankPlayers(stats, rel, key) {
  const cmp = (a, b) => {
    if (a[rel] !== b[rel]) return a[rel] - b[rel];
    if (a.complete && b.complete) {
      for (const n of LAST) {
        const d = tail(a, n, key) - tail(b, n, key);
        if (d) return d;
      }
    }
    return 0;
  };
  const started = rank(stats.filter((s) => s.played).map((s) => ({ ...s })), cmp);
  return [...started, ...stats.filter((s) => !s.played).map((s) => ({ ...s, pos: null }))];
}

const leaders = (ranked, finished) => {
  const ok = ranked.filter((s) => s.pos && (!finished || s.complete));
  return ok.filter((s) => s.pos === ok[0].pos);
};

export function compute(state) {
  const finished = state.phase === 'done';
  const byId = Object.fromEntries(state.players.map((p) => [p.id, p]));
  const stats = state.players.map((p) => playerStats(p, state));
  const medal = rankPlayers(stats, 'netRel', 'net');
  const gross = rankPlayers(stats, 'grossRel', 'gross');

  // Premios especiales. Cada línea deja su respuesta; si la línea dijo "nadie", no compite.
  const closed = (hole) => stats.length > 0 && stats.every((s) => s.holes[hole - 1].gross);
  const claims = (obj) => Object.entries(obj || {})
    .map(([line, c]) => ({ ...c, line: +line }))
    .filter((c) => c.p && byId[c.p] && byId[c.p].line === c.line);
  const ldC = claims(state.ld).sort((a, b) => b.t - a.t)[0]; // la última línea que movió la estaca
  const baC = claims(state.ba).filter((c) => c.cm != null).sort((a, b) => a.cm - b.cm || a.t - b.t)[0];
  const ld = { player: ldC ? byId[ldC.p] : null, firm: finished || closed(HOLE_LD) };
  const ba = { player: baC ? byId[baC.p] : null, cm: baC?.cm ?? null, firm: finished || closed(HOLE_BA) };

  // Equipos: suma de puntos; si un equipo tiene menos jugadores que el más
  // grande, se lleva a su equivalente. Los bonus se suman después del ajuste.
  const size = Math.max(0, ...TEAMS.map((t) => stats.filter((s) => s.p.team === t).length));
  const teams = TEAMS.map((id) => {
    const members = stats.filter((s) => s.p.team === id).sort((a, b) => b.pts - a.pts);
    const factor = members.length ? size / members.length : 0;
    const raw = sum(members.map((m) => m.pts));
    const bonus = [];
    if (ld.player?.team === id) bonus.push('ld');
    if (ba.player?.team === id) bonus.push('ba');
    return { id, members, factor, raw, adjusted: raw * factor, bonus, total: raw * factor + bonus.length * BONUS };
  }).filter((t) => t.members.length);
  const allIn = stats.length > 0 && stats.every((s) => s.complete);
  const near = (d) => (Math.abs(d) < 1e-9 ? 0 : d);
  rank(teams, (a, b) => {
    const d = near(b.total - a.total);
    if (d || !allIn) return d;
    for (const n of LAST) {
      const k = (t) => sum(t.members.map((m) => tail(m, n, 'pts'))) * t.factor;
      const e = near(k(b) - k(a));
      if (e) return e;
    }
    return 0;
  });

  const medalLead = leaders(medal, finished);
  const ids = new Set(medalLead.map((s) => s.p.id));
  // Quien gana medal no se lleva también el gross: pasa al siguiente.
  const grossLead = leaders(gross.filter((s) => !ids.has(s.p.id)), finished);
  const anyScore = stats.some((s) => s.played);
  const teamLead = anyScore ? teams.filter((t) => t.pos === 1) : [];
  return { stats, medal, gross, teams, size, ld, ba, medalLead, grossLead, teamLead, anyScore, allIn, finished };
}

export const rel = (n) => (n === 0 ? 'E' : n > 0 ? `+${n}` : `−${-n}`);
export const num = (n) => (Math.round(n * 10) / 10).toLocaleString('es-AR').replace('-', '−');
