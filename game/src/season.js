// Liga Nusantara career: the 6-club double round-robin league (10 rounds),
// the Piala Pasar Malam cup, the league table, training points and transfers.
// Other clubs' matches are simulated from a seed, so a season is reproducible.
import { CLUBS, FREE_AGENTS, WEATHER, cloneSquad } from './config.js';
import { createRandom, hashSeed } from './rng.js';

export const SAVE_KEY = 'liga-nusantara-save-v1';
const ROUNDS = 10;
const CUP_AFTER_ROUND = { qf: 3, sf: 6, f: 9 };

/** Round-robin pairings for 6 teams over 10 rounds (circle method, home/away swapped). */
function buildFixtures() {
  const ids = CLUBS.map((c) => c.id);
  const rounds = [];
  const fixed = ids[0];
  const rest = ids.slice(1);
  for (let r = 0; r < 5; r += 1) {
    const order = [fixed, ...rest.slice(r), ...rest.slice(0, r)];
    const round = [];
    for (let i = 0; i < 3; i += 1) {
      const home = order[i];
      const away = order[5 - i];
      round.push({ home: r % 2 === 0 ? home : away, away: r % 2 === 0 ? away : home });
    }
    rounds.push(round);
  }
  for (let r = 0; r < 5; r += 1) {
    rounds.push(rounds[r].map((m) => ({ home: m.away, away: m.home })));
  }
  return rounds;
}

export function createSeason(clubId, seed) {
  const season = {
    clubId,
    seed,
    round: 1, // next round to play (1..10)
    fixtures: buildFixtures(),
    results: [], // {round, home, away, homeGoals, awayGoals, cup?}
    table: {},
    training: 3, // points to spend between rounds
    trainingSpent: { shoot: 0, pass: 0, fitness: 0 },
    transfersLeft: 1,
    cup: { stage: 'qf', alive: true, bracket: null, champion: null },
    topScorers: {},
    log: [`Musim dimulai! ${clubName(clubId)} bergabung dengan Liga Nusantara.`],
    weather: null,
  };
  for (const c of CLUBS) {
    season.table[c.id] = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
  }
  season.cup.bracket = seedCupCup(season);
  return season;
}

export function clubName(id) {
  const c = CLUBS.find((x) => x.id === id);
  return c ? c.name : id;
}

function seedCupCup(season) {
  // Cup: 6 clubs, quarter-finals after round 3 (top 2 seeds get a bye).
  const rng = createRandom(hashSeed(`cup${season.seed}`));
  const ids = CLUBS.map((c) => c.id);
  for (let i = ids.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return {
    qf: [
      { home: ids[0], away: ids[1], played: false, winner: null },
      { home: ids[2], away: ids[3], played: false, winner: null },
    ],
    bye: [ids[4], ids[5]],
    sf: [null, null],
    f: null,
  };
}

export function nextFixture(season) {
  if (season.round > ROUNDS) return null;
  const round = season.fixtures[season.round - 1];
  return round.find((m) => m.home === season.clubId || m.away === season.clubId) ?? null;
}

export function roundWeather(season) {
  const rng = createRandom(hashSeed(`w${season.seed}-${season.round}`));
  return WEATHER[Math.floor(rng.next() * WEATHER.length)];
}

/** Simulate a match between two AI clubs; returns {homeGoals, awayGoals}. */
export function simulateMatch(homeId, awayId, seedText) {
  const rng = createRandom(hashSeed(seedText));
  const strength = (id) => {
    const club = CLUBS.find((c) => c.id === id);
    const avg = club.players.reduce((s, p) => s + p.shoot + p.pace, 0) / club.players.length;
    return avg;
  };
  const diff = (strength(homeId) - strength(awayId)) / 40;
  const homeGoals = Math.max(0, Math.round(1.35 + diff + rng.range(-1.1, 1.6)));
  const awayGoals = Math.max(0, Math.round(1.05 - diff + rng.range(-1.0, 1.5)));
  return { homeGoals, awayGoals };
}

function applyResult(season, home, away, hg, ag) {
  const t = season.table;
  t[home].p += 1; t[away].p += 1;
  t[home].gf += hg; t[home].ga += ag;
  t[away].gf += ag; t[away].ga += hg;
  if (hg > ag) { t[home].w += 1; t[away].l += 1; t[home].pts += 3; }
  else if (hg < ag) { t[away].w += 1; t[home].l += 1; t[away].pts += 3; }
  else { t[home].d += 1; t[away].d += 1; t[home].pts += 1; t[away].pts += 1; }
}

export function tableOrder(season) {
  return CLUBS.map((c) => c.id).sort((a, b) => {
    const ta = season.table[a]; const tb = season.table[b];
    if (tb.pts !== ta.pts) return tb.pts - ta.pts;
    const gdA = ta.gf - ta.ga; const gdB = tb.gf - tb.ga;
    if (gdB !== gdA) return gdB - gdA;
    return tb.gf - ta.gf;
  });
}

export function positionOf(season, clubId) {
  return tableOrder(season).indexOf(clubId) + 1;
}

/**
 * Record the player's match result, simulate the round's other matches, and
 * advance the round. Cup ties scheduled after this round are simulated too.
 */
export function finishRound(season, playerGoalsFor, playerGoalsAgainst, playerScorers) {
  const fixture = nextFixture(season);
  const round = season.round;
  if (fixture) {
    const isHome = fixture.home === season.clubId;
    const hg = isHome ? playerGoalsFor : playerGoalsAgainst;
    const ag = isHome ? playerGoalsAgainst : playerGoalsFor;
    season.results.push({ round, home: fixture.home, away: fixture.away, homeGoals: hg, awayGoals: ag, cup: false });
    applyResult(season, fixture.home, fixture.away, hg, ag);
    for (const name of playerScorers || []) {
      season.topScorers[name] = (season.topScorers[name] || 0) + 1;
    }
    season.log.push(`Ronde ${round}: ${clubName(fixture.home)} ${hg}-${ag} ${clubName(fixture.away)}.`);
  }
  // Simulate the round's other league matches.
  for (const m of season.fixtures[round - 1]) {
    if (m.home === season.clubId || m.away === season.clubId) continue;
    const r = simulateMatch(m.home, m.away, `r${season.seed}-${round}-${m.home}-${m.away}`);
    season.results.push({ round, home: m.home, away: m.away, homeGoals: r.homeGoals, awayGoals: r.awayGoals, cup: false });
    applyResult(season, m.home, m.away, r.homeGoals, r.awayGoals);
  }
  season.round += 1;
  season.training += 3;
  season.transfersLeft = 1;
  playCupRoundIfDue(season);
  return season;
}

function cupTieWinner(season, tie, stage) {
  // The player's cup ties are played live; AI ties are simulated here.
  if (tie.home === season.clubId || tie.away === season.clubId) return null; // played live
  const r = simulateMatch(tie.home, tie.away, `cup${season.seed}-${stage}-${tie.home}-${tie.away}`);
  let winner = r.homeGoals > r.awayGoals ? tie.home : r.awayGoals > r.homeGoals ? tie.away : null;
  if (!winner) {
    // Drawn cup tie: penalties, decided by the seed.
    const rng = createRandom(hashSeed(`pen${season.seed}-${stage}-${tie.home}`));
    winner = rng.next() < 0.5 ? tie.home : tie.away;
    season.log.push(`Piala: ${clubName(tie.home)} ${r.homeGoals}-${r.awayGoals} ${clubName(tie.away)} (adu penalti, ${clubName(winner)} lolos).`);
  } else {
    season.log.push(`Piala: ${clubName(tie.home)} ${r.homeGoals}-${r.awayGoals} ${clubName(tie.away)}.`);
  }
  tie.winner = winner;
  tie.played = true;
  return winner;
}

/** Simulate the AI ties of the current cup stage once its round has passed. */
function playCupRoundIfDue(season) {
  const done = season.round - 1; // rounds completed
  const bracket = season.cup.bracket;
  if (season.cup.stage === 'qf' && done >= CUP_AFTER_ROUND.qf) {
    for (const tie of bracket.qf) cupTieWinner(season, tie, 'qf');
  } else if (season.cup.stage === 'sf' && done >= CUP_AFTER_ROUND.sf) {
    for (const tie of bracket.sf) if (tie) cupTieWinner(season, tie, 'sf');
  } else if (season.cup.stage === 'f' && done >= CUP_AFTER_ROUND.f) {
    if (bracket.f) cupTieWinner(season, bracket.f, 'f');
  }
  advanceCupIfComplete(season);
}

/** When every tie of a stage is played, build the next stage from the winners. */
function advanceCupIfComplete(season) {
  const b = season.cup.bracket;
  if (season.cup.stage === 'qf' && b.qf.every((t) => t.played)) {
    const w = b.qf.map((t) => t.winner);
    if (w[0] && w[1]) {
      b.sf = [
        { home: w[0], away: b.bye[0], played: false, winner: null },
        { home: w[1], away: b.bye[1], played: false, winner: null },
      ];
      season.cup.stage = 'sf';
    }
  } else if (season.cup.stage === 'sf' && b.sf.every((t) => t && t.played)) {
    const w = b.sf.map((t) => t.winner);
    if (w[0] && w[1]) {
      b.f = { home: w[0], away: w[1], played: false, winner: null };
      season.cup.stage = 'f';
    }
  } else if (season.cup.stage === 'f' && b.f && b.f.played) {
    season.cup.champion = b.f.winner;
    season.cup.stage = 'done';
    if (b.f.winner) season.log.push(`Piala Pasar Malam dimenangkan ${clubName(b.f.winner)}!`);
  }
}

/** True when the current cup stage's round has passed and a tie is waiting. */
export function cupDue(season) {
  const done = season.round - 1;
  if (season.cup.stage === 'qf') return done >= CUP_AFTER_ROUND.qf;
  if (season.cup.stage === 'sf') return done >= CUP_AFTER_ROUND.sf;
  if (season.cup.stage === 'f') return done >= CUP_AFTER_ROUND.f;
  return false;
}

/** The player's next cup tie, if one is scheduled, due and unplayed. */
export function nextCupTie(season) {
  if (!season.cup.alive || !cupDue(season)) return null;
  const b = season.cup.bracket;
  if (season.cup.stage === 'qf') return b.qf.find((t) => !t.played && (t.home === season.clubId || t.away === season.clubId)) ?? null;
  if (season.cup.stage === 'sf') return (b.sf || []).find((t) => t && !t.played && (t.home === season.clubId || t.away === season.clubId)) ?? null;
  if (season.cup.stage === 'f') return b.f && !b.f.played && (b.f.home === season.clubId || b.f.away === season.clubId) ? b.f : null;
  return null;
}

/** Record a live cup result (the player's tie); returns the winner's id. */
export function finishCupTie(season, tie, homeGoals, awayGoals, penaltyWinner) {
  const winner = homeGoals > awayGoals ? tie.home : awayGoals > homeGoals ? tie.away : penaltyWinner;
  tie.played = true;
  tie.winner = winner;
  if (winner !== season.clubId) season.cup.alive = false;
  season.log.push(`Piala: ${clubName(tie.home)} ${homeGoals}-${awayGoals} ${clubName(tie.away)}${penaltyWinner ? ' (adu penalti)' : ''}. ${clubName(winner)} lolos.`);
  advanceCupIfComplete(season);
  return winner;
}

export function seasonOver(season) {
  return season.round > ROUNDS;
}

export function championId(season) {
  return tableOrder(season)[0];
}

export function saveSeason(season) {
  try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(season)); } catch { /* storage off */ }
}

export function loadSeason() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || !s.clubId || !Array.isArray(s.fixtures)) return null;
    return s;
  } catch { return null; }
}

export function clearSave() {
  try { window.localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

export function freeAgents() {
  return FREE_AGENTS;
}

export { cloneSquad };
