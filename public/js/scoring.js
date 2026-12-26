// Todo el reglamento de la Henschien Cup vive en este archivo.
// Tope por hoyo: al llegar a 10 el jugador levanta, anota 10 y sigue en el próximo.
export const MAX_GROSS = 10;
export const HOLE_LD = 5;
export const HOLE_BA = 16;

// Golpes que recibe un jugador en un hoyo según su handicap de juego.
export function strokes(hcp, si) {
  if (hcp >= 0) return Math.floor(hcp / 18) + (si <= hcp % 18 ? 1 : 0);
  const n = -hcp; // handicap "plus": devuelve golpes, empezando por el hoyo más fácil
  return -(Math.floor(n / 18) + (si > 18 - (n % 18) ? 1 : 0));
}

const sum = (a) => a.reduce((x, y) => x + y, 0);

export function playerStats(p, state) {
  const { par, si } = state.course;
  const g = state.scores[p.id] || [];
  const holes = [];
  for (let i = 0; i < 18; i++) {
    const st = strokes(p.hcp, si[i]);
    const gross = g[i] || null;
    const net = gross ? gross - st : null;
    holes.push({ n: i + 1, par: par[i], si: si[i], st, gross, net });
  }
  const done = holes.filter((h) => h.gross);
  return {
    p, holes,
    played: done.length,
    complete: done.length === 18,
    gross: sum(done.map((h) => h.gross)),
    net: sum(done.map((h) => h.net)),
    netRel: sum(done.map((h) => h.net - h.par)),
  };
}

// Desempate: la vuelta, los últimos 6 y los últimos 3. Si siguen iguales comparten el puesto y se define en la cancha.
const LAST = [9, 6, 3];
const tail = (s, n) => sum(s.holes.slice(18 - n).map((h) => h.net));

function rank(list, cmp) {
  list.sort(cmp);
  list.forEach((x, i) => { x.pos = i && cmp(list[i - 1], x) === 0 ? list[i - 1].pos : i + 1; });
  return list;
}

function rankPlayers(stats, finished) {
  // Mientras alguno de los empatados siga jugando, comparten el puesto. Se desempata cuando todos completan los 18.
  const open = new Set(finished ? [] : stats.filter((s) => s.played && !s.complete).map((s) => s.netRel));
  const cmp = (a, b) => {
    if (a.netRel !== b.netRel) return a.netRel - b.netRel;
    if (a.complete !== b.complete) return finished ? b.complete - a.complete : 0;
    if (a.complete && !open.has(a.netRel)) {
      for (const n of LAST) {
        const d = tail(a, n) - tail(b, n);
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
  const medal = rankPlayers(stats, finished);

  // Premios especiales. Cada línea deja su respuesta; si la línea dijo "nadie", no compite.
  const closed = (hole) => stats.length > 0 && stats.every((s) => s.holes[hole - 1].gross);
  const claims = (obj) => Object.entries(obj || {})
    .map(([line, c]) => ({ ...c, line: +line }))
    .filter((c) => c.p && byId[c.p] && byId[c.p].line === c.line);
  const ldC = claims(state.ld).sort((a, b) => b.t - a.t)[0]; // la última línea que movió la estaca
  const baC = claims(state.ba).filter((c) => c.cm != null).sort((a, b) => a.cm - b.cm || a.t - b.t)[0];
  const ld = { player: ldC ? byId[ldC.p] : null, firm: finished || closed(HOLE_LD) };
  const ba = { player: baC ? byId[baC.p] : null, cm: baC?.cm ?? null, firm: finished || closed(HOLE_BA) };

  const medalLead = leaders(medal, finished);
  return { stats, medal, ld, ba, medalLead, finished };
}

export const rel = (n) => (n === 0 ? 'E' : n > 0 ? `+${n}` : `−${-n}`);
