// The match engine: 5-a-side football on a top-down pitch. Physics, AI,
// passing, shooting, tackling, fouls and cards, set pieces, extra time and
// a penalty shoot-out. One fixed step (1/60 s) per call; the caller feeds
// input and reads the events bitmask back.
import { PITCH, GOAL_HALF, HALF_SECONDS, WEATHER } from './config.js';
import { createRandom } from './rng.js';

export const EVENT_GOAL = 1;
export const EVENT_FOUL = 2;
export const EVENT_CARD = 4;
export const EVENT_HALFTIME = 8;
export const EVENT_FULLTIME = 16;
export const EVENT_KICKOFF = 32;
export const EVENT_SAVE = 64;
export const EVENT_PENALTY = 128;
export const EVENT_SUB = 256;

const PLAYER_R = 11;
const BALL_R = 7;
const CROSSBAR_Z = 30;
const TRAP_DIST = 20;

/** Formation spots (fractions of pitch, from the team's own goal). */
const SPOTS = {
  GK: [[0.04, 0.5]],
  DEF: [[0.2, 0.28], [0.2, 0.72], [0.16, 0.5]],
  MID: [[0.42, 0.3], [0.42, 0.7], [0.38, 0.5]],
  FWD: [[0.68, 0.5], [0.62, 0.3], [0.62, 0.7], [0.72, 0.5]],
};

function formationSpots(formation, squad) {
  // squad: 8 players, starters are the first 5 by role order GK, DEF, MID, FWD.
  const byRole = { GK: [], DEF: [], MID: [], FWD: [] };
  for (const p of squad) byRole[p.pos].push(p);
  const starters = [];
  starters.push(byRole.GK[0]);
  const counts = { DEF: formation.def, MID: formation.mid, FWD: formation.fwd };
  for (const role of ['DEF', 'MID', 'FWD']) {
    for (let i = 0; i < counts[role] && byRole[role][i]; i += 1) starters.push(byRole[role][i]);
  }
  while (starters.length < 5) {
    for (const role of ['MID', 'DEF', 'FWD']) {
      const extra = byRole[role].find((p) => !starters.includes(p));
      if (extra) { starters.push(extra); break; }
    }
  }
  const bench = squad.filter((p) => !starters.includes(p));
  return { starters, bench };
}

function spotFor(player, index, formation, attackDir) {
  const spots = SPOTS[player.pos] || SPOTS.MID;
  const spot = spots[Math.min(index, spots.length - 1)];
  const fx = attackDir > 0 ? spot[0] : 1 - spot[0];
  return {
    x: PITCH.x + fx * PITCH.w,
    y: PITCH.y + spot[1] * PITCH.h,
  };
}

export function createMatch(opts) {
  const { home, away, homeSquad, awaySquad, weather, cup, seed, playerSide, formation, tactics } = opts;
  const rng = createRandom(seed ?? 12345);
  const rain = weather.rain;
  const mkTeam = (club, squad, side) => {
    const { starters, bench } = formationSpots(formation, squad);
    const players = starters.map((p, i) => {
      const attackDir = side === 0 ? 1 : -1;
      const home = spotFor(p, i, formation, attackDir);
      return {
        ...p, side, idx: i, x: home.x, y: home.y, vx: 0, vy: 0,
        hx: home.x, hy: home.y, facing: attackDir, fitness: 92 + (p.fitnessBonus || 0),
        cards: 0, sentOff: false, diving: 0, diveX: 0, diveY: 0, lunge: 0, tackleCd: 0, hasBall: false,
      };
    });
    return { club, squad, players, bench: bench.map((p) => ({ ...p, fitness: 100 })), side, formation };
  };
  const teams = [mkTeam(home, homeSquad, 0), mkTeam(away, awaySquad, 1)];
  const match = {
    home, away, teams, weather, cup: !!cup, rng, seed: seed ?? 12345,
    playerSide: playerSide ?? 0,
    clock: 0, half: 1, score: [0, 0],
    phase: 'kickoff', phaseT: 0, kickoffSide: 0,
    ball: { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: 0, passTo: null },
    controlled: null,
    events: [],
    log: [],
    scorers: [[], []],
    stats: { goals: {}, assists: {}, tackles: {}, cards: {} },
    crowd: 0.4,
    rain,
    penalties: null,
    subsUsed: [0, 0],
    finished: false,
    winner: null,
    tactics: tactics || { press: 1, tempo: 1 },
    formation,
    goalFlash: 0,
    lastGoalScorer: null,
    foulInfo: null,
    shotStats: { shots: [0, 0], saves: [0, 0], passes: [0, 0], completed: [0, 0], intercepted: [0, 0] },
  };
  match.controlled = teams[match.playerSide].players[3];
  resetPositions(match, 0);
  return match;
}

function resetPositions(match, kickoffSide) {
  const { teams, ball } = match;
  for (const team of teams) {
    for (const p of team.players) {
      p.x = p.hx; p.y = p.hy; p.vx = 0; p.vy = 0; p.diving = 0; p.lunge = 0;
    }
  }
  // Swap attack direction after half-time: the teams turn around.
  if (match.half === 2) {
    for (const team of teams) {
      for (const p of team.players) {
        const spot = spotFor(p, p.idx, match.formation, team.side === 0 ? -1 : 1);
        p.hx = spot.x; p.hy = spot.y; p.x = spot.x; p.y = spot.y;
      }
    }
  }
  ball.x = PITCH.x + PITCH.w / 2;
  ball.y = PITCH.y + PITCH.h / 2;
  ball.z = 0; ball.vx = 0; ball.vy = 0; ball.vz = 0;
  ball.owner = null; ball.passTo = null;
  const kicker = teams[kickoffSide].players.find((p) => p.pos === 'FWD') || teams[kickoffSide].players[3];
  ball.owner = kicker;
  ball.lastTouch = kickoffSide;
  match.kickoffSide = kickoffSide;
  match.phase = 'kickoff';
  match.phaseT = 0;
}

function attackDir(match, side) {
  // Side 0 attacks right in half 1, left in half 2; side 1 the opposite.
  const base = side === 0 ? 1 : -1;
  return match.half === 1 ? base : -base;
}

function goalX(match, side) {
  return attackDir(match, side) > 0 ? PITCH.x + PITCH.w : PITCH.x;
}

function goalCenterY() {
  return PITCH.y + PITCH.h / 2;
}

function speedOf(p) {
  const fit = p.fitness < 30 ? 0.78 : p.fitness < 60 ? 0.9 : 1;
  return (150 + p.pace * 1.15) * fit;
}

function movePlayer(p, tx, ty, dt, sprint) {
  const dx = tx - p.x; const dy = ty - p.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) { p.vx *= 0.8; p.vy *= 0.8; return; }
  const sp = speedOf(p) * (sprint ? 1.28 : 1);
  const want = Math.min(sp, dist * 8);
  p.vx = (dx / dist) * want;
  p.vy = (dy / dist) * want;
  p.x += p.vx * dt; p.y += p.vy * dt;
  p.facing = dx >= 0 ? 1 : -1;
  if (sprint) p.fitness = Math.max(0, p.fitness - 9 * dt);
  else p.fitness = Math.min(100, p.fitness + 2.5 * dt);
}

function clampToPitch(p) {
  p.x = Math.max(PITCH.x + PLAYER_R, Math.min(PITCH.x + PITCH.w - PLAYER_R, p.x));
  p.y = Math.max(PITCH.y + PLAYER_R, Math.min(PITCH.y + PITCH.h - PLAYER_R, p.y));
}

function nearestTo(players, x, y) {
  let best = null; let bd = Infinity;
  for (const p of players) {
    if (p.sentOff) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function teamHasBall(match) {
  return match.ball.owner ? match.ball.owner.side : null;
}

function recordStat(match, kind, name) {
  if (!name) return;
  match.stats[kind][name] = (match.stats[kind][name] || 0) + 1;
}

function doPass(match, passer, tx, ty) {
  const ball = match.ball;
  const mates = match.teams[passer.side].players.filter((p) => p !== passer && !p.sentOff);
  if (mates.length === 0) return false;
  let best = null; let bestScore = -Infinity;
  const wantX = tx - passer.x; const wantY = ty - passer.y;
  const wantLen = Math.hypot(wantX, wantY) || 1;
  const dir = attackDir(match, passer.side);
  for (const m of mates) {
    const dx = m.x - passer.x; const dy = m.y - passer.y;
    const dist = Math.hypot(dx, dy) || 1;
    const align = (dx * wantX + dy * wantY) / (dist * wantLen);
    const oppNear = match.teams[1 - passer.side].players.some((o) => !o.sentOff && Math.hypot(o.x - m.x, o.y - m.y) < 46);
    // Forward progress matters most: a marked forward is still the right pass.
    const forward = ((m.x - passer.x) * dir) / 900;
    const score = align * 1.6 + forward * 1.2 + (1 - dist / 900) + (oppNear ? -0.25 : 0.3) + (m.pos === 'FWD' ? 0.5 : 0);
    if (score > bestScore) { bestScore = score; best = m; }
  }
  if (!best) return false;
  const lead = 0.22;
  const gx = best.x + best.vx * lead;
  const gy = best.y + best.vy * lead;
  match.shotStats.passes[passer.side] += 1;
  const dx = gx - ball.x; const dy = gy - ball.y;
  const dist = Math.hypot(dx, dy) || 1;
  const power = Math.min(640, 380 + dist * 0.55 + passer.pass * 1.4);
  ball.vx = (dx / dist) * power;
  ball.vy = (dy / dist) * power;
  ball.vz = 0;
  ball.owner = null;
  ball.passTo = best;
  ball.lastTouch = passer.side;
  recordStat(match, 'assists', null);
  return true;
}

function doShoot(match, shooter, aimY) {
  const ball = match.ball;
  match.lastShooter = shooter.name;
  const dir = attackDir(match, shooter.side);
  const gx = goalX(match, shooter.side);
  match.shotStats.shots[shooter.side] += 1;
  const dx0 = gx - ball.x; const dy0 = (aimY ?? goalCenterY()) - ball.y;
  const dist0 = Math.hypot(dx0, dy0) || 1;
  // Aim error grows with distance: close shots are on target, long ones often miss wide.
  const spread = GOAL_HALF * (1.0 + dist0 / 300);
  const gy = aimY !== undefined ? aimY : goalCenterY() + (match.rng.next() - 0.5) * spread * 2;
  const dx = gx - ball.x; const dy = gy - ball.y;
  const dist = Math.hypot(dx, dy) || 1;
  const fit = shooter.fitness < 30 ? 0.85 : 1;
  const power = Math.min(920, (560 + shooter.shoot * 3.4 + dist * 0.12) * fit * match.weather.ballBoost);
  ball.vx = (dx / dist) * power;
  ball.vy = (dy / dist) * power;
  ball.vz = dist > 320 ? 120 + match.rng.next() * 130 : 40 + match.rng.next() * 60;
  ball.owner = null;
  ball.passTo = null;
  ball.lastTouch = shooter.side;
  // The goalkeeper reads the shot and dives — but guesses the corner.
  const gk = match.teams[1 - shooter.side].players.find((p) => p.pos === 'GK');
  if (gk && !gk.sentOff) {
    gk.diving = 0.55;
    gk.diveX = gx - dir * 30;
    gk.diveY = gy + (match.rng.next() - 0.5) * 70;
  }
  return true;
}

function tryTackle(match, tackler) {
  const ball = match.ball;
  const carrier = ball.owner;
  if (!carrier || carrier.side === tackler.side) return;
  if (tackler.tackleCd > 0) return; // one tackle attempt per player per 1.2 s
  const dist = Math.hypot(carrier.x - tackler.x, carrier.y - tackler.y);
  if (dist > 34) return;
  tackler.tackleCd = 1.2;
  tackler.lunge = 0.3;
  const dirToCarrier = Math.atan2(carrier.y - tackler.y, carrier.x - tackler.x);
  tackler.vx = Math.cos(dirToCarrier) * 420;
  tackler.vy = Math.sin(dirToCarrier) * 420;
  // A tackle from behind (against the carrier's run) risks a foul.
  const carrierDir = Math.atan2(carrier.vy, carrier.vx || 0.001);
  let angleDiff = Math.abs(dirToCarrier - carrierDir);
  if (angleDiff > Math.PI) angleDiff = 2 * Math.PI - angleDiff;
  const fromBehind = angleDiff > 2.1;
  const foulChance = fromBehind ? 0.3 : 0.07;
  if (match.rng.next() < foulChance) {
    giveFoul(match, tackler, carrier);
    return;
  }
  const winChance = 0.62 + (tackler.pace - carrier.pace) / 300;
  if (match.rng.next() < winChance) {
    ball.owner = tackler;
    ball.lastTouch = tackler.side;
    recordStat(match, 'tackles', tackler.name);
    match.events.push({ type: 'tackle', player: tackler.name });
  }
}

function giveFoul(match, offender, victim) {
  const ball = match.ball;
  match.phase = 'freekick';
  match.phaseT = 0;
  match.foulInfo = { x: victim.x, y: victim.y, side: 1 - offender.side, offender };
  ball.x = victim.x; ball.y = victim.y; ball.z = 0; ball.vx = 0; ball.vy = 0; ball.vz = 0;
  ball.owner = null; ball.passTo = null;
  // Card: a bad foul, or a repeat offender, draws yellow; two yellows is red.
  const bad = match.rng.next() < 0.22;
  offender.cards += bad ? 1 : 0;
  if (bad) {
    recordStat(match, 'cards', offender.name);
    if (offender.cards >= 2) {
      offender.sentOff = true;
      match.events.push({ type: 'red', player: offender.name });
      match.log.push(`Kartu merah! ${offender.name} diusir.`);
    } else {
      match.events.push({ type: 'yellow', player: offender.name });
      match.log.push(`Kartu kuning untuk ${offender.name}.`);
    }
  } else {
    match.events.push({ type: 'foul', player: offender.name });
    match.log.push(`Pelanggaran oleh ${offender.name}. Tendangan bebas.`);
  }
  // Place the fouled team's nearest player on the ball.
  const taker = nearestTo(match.teams[1 - offender.side].players, ball.x, ball.y);
  if (taker) { taker.x = ball.x - 24; taker.y = ball.y; }
  else {
    // No one left on that team to take it: the other team restarts instead.
    const other = nearestTo(match.teams[offender.side].players, ball.x, ball.y);
    if (other) ball.owner = other;
  }
}

function awardGoal(match, side, scorer) {
  match.score[side] += 1;
  match.goalFlash = 1;
  match.crowd = 1;
  if (scorer) {
    match.scorers[side].push(scorer.name);
    recordStat(match, 'goals', scorer.name);
    match.lastGoalScorer = scorer.name;
  }
  match.log.push(`GOOOL! ${scorer ? scorer.name : ''} — ${match.home.short} ${match.score[0]}-${match.score[1]} ${match.away.short}.`);
  match.events.push({ type: 'goal', side, scorer: scorer ? scorer.name : null });
  match.phase = 'goal';
  match.phaseT = 0;
}

function checkBallOut(match) {
  const ball = match.ball;
  const top = PITCH.y; const bottom = PITCH.y + PITCH.h;
  const left = PITCH.x; const right = PITCH.x + PITCH.w;
  const gy = goalCenterY();
  // Across a goal line.
  if (ball.x < left || ball.x > right) {
    const inMouth = Math.abs(ball.y - gy) < GOAL_HALF && ball.z < CROSSBAR_Z;
    if (inMouth) {
      const side = ball.x < left ? (attackDir(match, 0) < 0 ? 0 : 1) : (attackDir(match, 0) > 0 ? 0 : 1);
      const scorer = ball.lastTouch === side
        ? match.teams[side].players.find((p) => p.name === match.lastShooter) ?? null
        : null;
      awardGoal(match, side, scorer);
      return true;
    }
    // Behind the goal: goal kick if the attacker touched it last, else a corner.
    const attackerTouched = ball.lastTouch === (ball.x < left ? (attackDir(match, 0) < 0 ? 0 : 1) : (attackDir(match, 0) > 0 ? 0 : 1));
    if (attackerTouched) startGoalKick(match, ball.x < left ? 0 : 1);
    else startCorner(match, ball.x < left ? 0 : 1);
    return true;
  }
  // Over a touchline: throw-in to the team that did not touch it last.
  if (ball.y < top || ball.y > bottom) {
    const side = 1 - ball.lastTouch;
    ball.y = ball.y < top ? top + 4 : bottom - 4;
    ball.x = Math.max(left + 10, Math.min(right - 10, ball.x));
    ball.vx = 0; ball.vy = 0; ball.vz = 0; ball.z = 0;
    ball.owner = null; ball.passTo = null;
    match.phase = 'throwin';
    match.phaseT = 0;
    match.throwSide = side;
    match.events.push({ type: 'throwin', side });
    return true;
  }
  return false;
}

function startGoalKick(match, defendingSide) {
  const ball = match.ball;
  const gk = match.teams[defendingSide].players.find((p) => p.pos === 'GK');
  const gx = defendingSide === 0 ? PITCH.x + 60 : PITCH.x + PITCH.w - 60;
  ball.x = gx; ball.y = goalCenterY(); ball.z = 0; ball.vx = 0; ball.vy = 0; ball.vz = 0;
  ball.owner = gk || null; ball.passTo = null; ball.lastTouch = defendingSide;
  match.phase = 'goalkick';
  match.phaseT = 0;
}

function startCorner(match, defendingSide) {
  const ball = match.ball;
  const attackingSide = 1 - defendingSide;
  const cx = defendingSide === 0 ? PITCH.x + 12 : PITCH.x + PITCH.w - 12;
  const cy = ball.y < goalCenterY() ? PITCH.y + 12 : PITCH.y + PITCH.h - 12;
  ball.x = cx; ball.y = cy; ball.z = 0; ball.vx = 0; ball.vy = 0; ball.vz = 0;
  ball.owner = null; ball.passTo = null; ball.lastTouch = attackingSide;
  match.phase = 'corner';
  match.phaseT = 0;
  match.cornerSide = attackingSide;
  match.events.push({ type: 'corner', side: attackingSide });
}

/** AI: where should this player run to right now? */
function aiTarget(match, p) {
  const ball = match.ball;
  const dir = attackDir(match, p.side);
  const hasBall = teamHasBall(match) === p.side;
  const ballLoose = !ball.owner;
  // A pass is coming to this player: run to meet it, cutting the ball off.
  if (ball.passTo === p) {
    return { x: ball.x + ball.vx * 0.25, y: ball.y + ball.vy * 0.25 };
  }
  if (p.pos === 'GK') {
    const gx = p.side === 0 ? PITCH.x + 26 : PITCH.x + PITCH.w - 26;
    const ty = goalCenterY() + (ball.y - goalCenterY()) * 0.35;
    return { x: gx, y: ty };
  }
  if (hasBall) {
    if (ball.owner === p) {
      // Dribble upfield, veering away from the nearest opponent.
      const opp = nearestTo(match.teams[1 - p.side].players, p.x, p.y);
      let vy = 0;
      if (opp && Math.hypot(opp.x - p.x, opp.y - p.y) < 90) vy = p.y < opp.y ? -60 : 60;
      return { x: p.x + dir * 120, y: p.y + vy };
    }
    // Support: spread out ahead of the ball.
    const lane = p.pos === 'FWD' ? 0.8 : p.pos === 'MID' ? 0.55 : 0.35;
    return { x: PITCH.x + (dir > 0 ? lane : 1 - lane) * PITCH.w, y: p.hy + (ball.y - p.hy) * 0.25 };
  }
  // Defending: the nearest outfielder presses the ball, the rest hold shape.
  const mates = match.teams[p.side].players.filter((q) => q.pos !== 'GK' && !q.sentOff);
  const presser = ball.owner ? nearestTo(mates, ball.x, ball.y) : null;
  if (presser === p) return { x: ball.x + ball.vx * 0.2, y: ball.y + ball.vy * 0.2 };
  if (ballLoose) {
    const chaser = nearestTo(mates, ball.x, ball.y);
    if (chaser === p) return { x: ball.x + ball.vx * 0.3, y: ball.y + ball.vy * 0.3 };
  }
  // Hold formation, shifted toward the ball.
  const press = match.tactics.press * 40;
  return { x: p.hx + (ball.x - p.hx) * 0.12, y: p.hy + (ball.y - p.hy) * 0.22 + (p.side === 0 ? press * 0 : 0) };
}

function aiDecide(match, p, dt) {
  const ball = match.ball;
  // AI shoots when close to goal with the ball; passes when pressed.
  // Rates are per second (dt-scaled), not per step.
  if (ball.owner === p) {
    const gx = goalX(match, p.side);
    const dist = Math.hypot(gx - p.x, goalCenterY() - p.y);
    const opp = nearestTo(match.teams[1 - p.side].players, p.x, p.y);
    const pressed = opp && Math.hypot(opp.x - p.x, opp.y - p.y) < 40;
    // Shoot more often from close range, rarely from distance.
    const shootRate = dist < 160 ? 0.4 : dist < 300 ? 0.18 : 0;
    if (dist < 300 && match.rng.next() < shootRate * dt) doShoot(match, p);
    else if (pressed && match.rng.next() < 0.9 * dt) doPass(match, p, p.x + attackDir(match, p.side) * 200, p.y);
  }
  // AI tackles when close to the carrier.
  if (ball.owner && ball.owner.side !== p.side && p.pos !== 'GK') {
    const d = Math.hypot(ball.owner.x - p.x, ball.owner.y - p.y);
    if (d < 30 && match.rng.next() < 1.2 * dt) tryTackle(match, p);
  }
}

function stepPlayers(match, dt, input) {
  const ball = match.ball;
  for (const team of match.teams) {
    for (const p of team.players) {
      if (p.sentOff) continue;
      if (p.tackleCd > 0) p.tackleCd -= dt;
      if (p.diving > 0) {
        p.diving -= dt;
        p.x += (p.diveX - p.x) * Math.min(1, dt * 12);
        p.y += (p.diveY - p.y) * Math.min(1, dt * 12);
        clampToPitch(p);
        continue;
      }
      if (p.lunge > 0) {
        p.lunge -= dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        clampToPitch(p);
        continue;
      }
      if (p === match.controlled && team.side === match.playerSide) {
        const mv = input.move;
        if (mv.mouse) {
          const dx = mv.mx - p.x; const dy = mv.my - p.y;
          const d = Math.hypot(dx, dy);
          if (d > 14) movePlayer(p, mv.mx, mv.my, dt, input.sprint);
          else { p.vx *= 0.8; p.vy *= 0.8; }
        } else if (mv.mx !== 0 || mv.my !== 0) {
          movePlayer(p, p.x + mv.mx * 100, p.y + mv.my * 100, dt, input.sprint);
        } else {
          p.vx *= 0.85; p.vy *= 0.85;
        }
      } else {
        const t = aiTarget(match, p);
        const sprint = ball.owner === p && Math.abs(goalX(match, p.side) - p.x) < 420;
        movePlayer(p, t.x, t.y, dt, sprint);
        aiDecide(match, p, dt);
      }
      clampToPitch(p);
    }
  }
}

function stepBall(match, dt) {
  const ball = match.ball;
  if (ball.owner) {
    const o = ball.owner;
    ball.x = o.x + o.facing * 15;
    ball.y = o.y + 6;
    ball.z = 0; ball.vx = 0; ball.vy = 0; ball.vz = 0;
    return;
  }
  const decay = Math.exp(-(match.weather.drag ?? 1.1) * dt);
  ball.vx *= decay;
  ball.vy *= decay;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.z > 0 || ball.vz !== 0) {
    ball.vz -= 520 * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) { ball.z = 0; ball.vz = 0; }
  }
  // Trapping: a low ball is taken by a player near it. The intended receiver
  // of a pass traps from further out and at higher speed; a defender right on
  // the ball cuts the pass out; a loose ball goes to whoever is closest.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (ball.z < 16) {
    let best = null; let bd = Infinity;
    for (const team of match.teams) {
      for (const p of team.players) {
        if (p.sentOff || p.diving > 0) continue;
        const d = Math.hypot(p.x - ball.x, p.y - ball.y);
        if (d < bd) { bd = d; best = p; }
      }
    }
    const trapBy = (player) => {
      if (ball.passTo && player !== ball.passTo) match.shotStats.intercepted[player.side] += 1;
      else if (ball.passTo) match.shotStats.completed[player.side] += 1;
      ball.owner = player;
      ball.lastTouch = player.side;
      ball.passTo = null;
      ball.vx = 0; ball.vy = 0;
      if (player.side !== match.playerSide) {
        // Opponent won it: the controlled player switches to the nearest man.
        match.controlled = nearestTo(match.teams[match.playerSide].players, ball.x, ball.y) || match.controlled;
      }
    };
    const recv = ball.passTo;
    // 1. A defender right on the ball cuts the pass out.
    if (recv && best && best !== recv && bd < 14 && speed < 560) trapBy(best);
    // 2. The intended receiver takes the pass.
    if (!ball.owner && recv && !recv.sentOff && recv.diving <= 0) {
      const rd = Math.hypot(recv.x - ball.x, recv.y - ball.y);
      if (rd < 30 && speed < 560) trapBy(recv);
    }
    // 3. Anyone close takes a slow, loose ball.
    if (!ball.owner && best && bd < TRAP_DIST && speed < 430) {
      if (!recv || best === recv || bd < 14) trapBy(best);
    }
  }
  // Goalkeeper save: a diving keeper near a fast ball parries it.
  const gkSave = (team) => {
    const gk = team.players.find((p) => p.pos === 'GK');
    if (!gk || gk.diving <= 0 || gk.sentOff) return;
    const d = Math.hypot(gk.x - ball.x, gk.y - ball.y);
    const speed = Math.hypot(ball.vx, ball.vy);
    if (d < 28 && ball.z < CROSSBAR_Z + 20 && speed > 380) {
      // Parry it clear: back upfield and wide toward the touchline, so the
      // rebound does not drop at the shooter's feet for another instant shot.
      const away = gk.x < PITCH.x + PITCH.w / 2 ? 1 : -1;
      ball.vx = -ball.vx * 0.7 + away * 120;
      ball.vy = (match.rng.next() < 0.5 ? -1 : 1) * (350 + match.rng.next() * 200);
      ball.vz = 200;
      ball.owner = null;
      match.shotStats.saves[team.side] += 1;
      match.events.push({ type: 'save', player: gk.name });
      match.crowd = Math.min(1, match.crowd + 0.3);
    }
  };
  gkSave(match.teams[0]);
  gkSave(match.teams[1]);
}

function autoSwitch(match) {
  const ball = match.ball;
  const team = match.teams[match.playerSide];
  if (!ball.owner) {
    const near = nearestTo(team.players, ball.x, ball.y);
    if (near && near !== match.controlled && Math.hypot(near.x - ball.x, near.y - ball.y) < 130) match.controlled = near;
  } else if (ball.owner.side === match.playerSide && ball.owner !== match.controlled) {
    match.controlled = ball.owner;
  } else if (ball.owner.side !== match.playerSide) {
    const near = nearestTo(team.players, ball.x, ball.y);
    if (near && near !== match.controlled) match.controlled = near;
  }
}

function endHalf(match) {
  if (match.half === 1) {
    match.half = 2;
    match.clock = HALF_SECONDS;
    resetPositions(match, 1 - match.kickoffSide);
    match.phase = 'halftime';
    match.phaseT = 0;
    match.events.push({ type: 'halftime' });
    match.log.push(`Babak pertama usai: ${match.home.short} ${match.score[0]}-${match.score[1]} ${match.away.short}.`);
  } else {
    match.phase = 'fulltime';
    match.phaseT = 0;
    match.events.push({ type: 'fulltime' });
    if (match.cup && match.score[0] === match.score[1]) {
      match.phase = 'penalties';
      match.phaseT = 0;
      startPenalties(match);
    } else {
      match.finished = true;
      match.winner = match.score[0] > match.score[1] ? 0 : match.score[1] > match.score[0] ? 1 : null;
      match.log.push(`Pertandingan usai: ${match.home.short} ${match.score[0]}-${match.score[1]} ${match.away.short}.`);
    }
  }
}

function startPenalties(match) {
  match.penalties = {
    kicks: [], // {side, scored}
    turn: 0, // side taking the next kick
    aim: { x: 0, y: 0 },
    power: 0.5, powerDir: 1, powerMoving: true,
    state: 'aim', // aim -> run -> done
    stateT: 0,
    gkDive: 0,
    message: 'Adu penalti! Klik ke arah gawang lalu tekan X.',
  };
  match.events.push({ type: 'penalties' });
}

function stepPenalties(match, dt, input) {
  const pen = match.penalties;
  if (!pen) return;
  pen.stateT += dt;
  if (pen.state === 'aim') {
    if (input.mouse) { pen.aim.x = input.mouse.x; pen.aim.y = input.mouse.y; }
    pen.power += pen.powerDir * dt * 1.4;
    if (pen.power > 1) { pen.power = 1; pen.powerDir = -1; }
    if (pen.power < 0.15) { pen.power = 0.15; pen.powerDir = 1; }
    if (input.shoot) {
      // Resolve the kick.
      const dir = attackDir(match, pen.turn);
      const gx = goalX(match, pen.turn);
      const targetY = Math.max(goalCenterY() - GOAL_HALF + 8, Math.min(goalCenterY() + GOAL_HALF - 8, pen.aim.y || goalCenterY()));
      const gk = match.teams[1 - pen.turn].players.find((p) => p.pos === 'GK');
      const dive = (match.rng.next() - 0.5) * GOAL_HALF * 2;
      const gkY = goalCenterY() + dive;
      const saved = Math.abs(gkY - targetY) < 26 && pen.power < 0.92;
      const missed = pen.power > 0.95 && match.rng.next() < 0.3;
      const scored = !saved && !missed;
      pen.kicks.push({ side: pen.turn, scored });
      pen.state = 'run';
      pen.stateT = 0;
      pen.lastResult = scored ? 'GOL!' : saved ? 'DITANGKAP!' : 'MELESET!';
      if (gk) { gk.diving = 0.5; gk.diveX = gx - dir * 20; gk.diveY = gkY; }
      match.ball.x = PITCH.x + PITCH.w / 2; match.ball.y = goalCenterY();
      match.ball.vx = dir * (300 + pen.power * 400); match.ball.vy = (targetY - goalCenterY()) * 2.2;
      match.ball.owner = null;
      match.events.push({ type: 'penalty-kick', side: pen.turn, scored });
    } else if (pen.turn !== match.playerSide) {
      // The AI takes its kick after a beat.
      if (pen.stateT > 0.9) {
        pen.aim.y = goalCenterY() + (match.rng.next() - 0.5) * GOAL_HALF * 1.6;
        pen.power = 0.5 + match.rng.next() * 0.4;
        input.shoot = true;
        stepPenalties(match, 0, input);
        return;
      }
    }
  } else if (pen.state === 'run') {
    stepBall(match, dt);
    if (pen.stateT > 1.1) {
      // Next kick, or the shoot-out is decided.
      const a = pen.kicks.filter((k) => k.side === 0 && k.scored).length;
      const b = pen.kicks.filter((k) => k.side === 1 && k.scored).length;
      const ka = pen.kicks.filter((k) => k.side === 0).length;
      const kb = pen.kicks.filter((k) => k.side === 1).length;
      const remaining = (side, taken) => 5 - taken;
      let winner = null;
      if (ka >= 5 && kb >= 5) winner = a > b ? 0 : b > a ? 1 : null;
      if (a > b + remaining(1, kb)) winner = 0;
      if (b > a + remaining(0, ka)) winner = 1;
      if (winner !== null) {
        match.winner = winner;
        match.finished = true;
        match.phase = 'fulltime';
        match.penalties.done = true;
        match.log.push(`Adu penalti ${a}-${b}. ${match.teams[winner].club.name} menang!`);
        match.events.push({ type: 'fulltime' });
        return;
      }
      if (ka === kb && ka >= 5) {
        // Sudden death continues past five each.
        pen.turn = 1 - pen.turn;
      } else {
        pen.turn = ka <= kb ? 0 : 1;
        if (ka === kb) pen.turn = 0;
        else pen.turn = ka > kb ? 1 : 0;
      }
      pen.state = 'aim';
      pen.stateT = 0;
      pen.power = 0.5;
      pen.aim = { x: 0, y: 0 };
      // Reset the ball and the keeper for the next kick.
      resetPositions(match, pen.turn);
      match.phase = 'penalties';
    }
  }
}

/** Substitute a starter with a bench player (half-time or before kick-off). */
export function substitute(match, side, outIdx, inIdx) {
  const team = match.teams[side];
  if (match.subsUsed[side] >= 3) return false;
  const out = team.players[outIdx];
  const inn = team.bench[inIdx];
  if (!out || !inn) return false;
  const replacement = {
    ...inn, side, idx: outIdx, x: out.x, y: out.y, vx: 0, vy: 0,
    hx: out.hx, hy: out.hy, facing: out.facing, fitness: 100,
    cards: 0, sentOff: false, diving: 0, diveX: 0, diveY: 0, lunge: 0, tackleCd: 0, hasBall: false,
  };
  team.players[outIdx] = replacement;
  team.bench.splice(inIdx, 1);
  team.bench.push({ ...out, fitness: Math.max(20, out.fitness) });
  match.subsUsed[side] += 1;
  if (match.controlled === out) match.controlled = replacement;
  if (match.ball.owner === out) match.ball.owner = replacement;
  match.events.push({ type: 'sub', side, out: out.name, in: inn.name });
  match.log.push(`Pergantian: ${inn.name} masuk menggantikan ${out.name}.`);
  return true;
}

export function matchMinute(match) {
  return Math.min(90, Math.floor((match.clock / (HALF_SECONDS * 2)) * 90));
}

export function clockText(match) {
  const m = matchMinute(match);
  const s = Math.floor(((match.clock / (HALF_SECONDS * 2)) * 90 - m) * 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** One fixed step. `input` is {move:{mx,my,mouse}, pass, shoot, tackle, switch, sprint, mouse:{x,y}}. */
export function stepMatch(match, dt, input) {
  match.events = [];
  if (match.phase === 'penalties') {
    stepPenalties(match, dt, input);
    match.goalFlash = Math.max(0, match.goalFlash - dt * 0.5);
    return match.events;
  }
  if (match.phase === 'fulltime') return match.events;

  match.goalFlash = Math.max(0, match.goalFlash - dt * 0.5);
  match.crowd = Math.max(0.35, match.crowd - dt * 0.05);

  if (match.phase === 'kickoff' || match.phase === 'goal') {
    match.phaseT += dt;
    if (match.phaseT > (match.phase === 'goal' ? 2.2 : 0.9)) {
      if (match.phase === 'goal') resetPositions(match, 1 - match.kickoffSide);
      match.phase = 'play';
      match.phaseT = 0;
      match.events.push({ type: 'kickoff' });
    }
    return match.events;
  }
  if (match.phase === 'halftime') {
    match.phaseT += dt;
    if (match.phaseT > 3) {
      match.phase = 'kickoff';
      match.phaseT = 0;
    }
    return match.events;
  }
  if (match.phase === 'throwin') {
    match.phaseT += dt;
    if (match.phaseT > 0.7) {
      const taker = nearestTo(match.teams[match.throwSide].players, match.ball.x, match.ball.y);
      if (taker) { match.ball.owner = taker; match.ball.lastTouch = match.throwSide; }
      match.phase = 'play';
      match.phaseT = 0;
    }
    return match.events;
  }
  if (match.phase === 'goalkick') {
    match.phaseT += dt;
    if (match.phaseT > 0.6) {
      const gk = match.ball.owner;
      if (gk) doPass(match, gk, gk.x + attackDir(match, gk.side) * 250, gk.y);
      match.phase = 'play';
      match.phaseT = 0;
    }
    return match.events;
  }
  if (match.phase === 'corner') {
    match.phaseT += dt;
    if (match.phaseT > 0.8) {
      const taker = nearestTo(match.teams[match.cornerSide].players, match.ball.x, match.ball.y);
      if (taker) {
        const gx = goalX(match, match.cornerSide);
        doShoot(match, taker, goalCenterY() + (match.rng.next() - 0.5) * 60);
        match.ball.vz = 160;
      }
      match.phase = 'play';
      match.phaseT = 0;
    }
    return match.events;
  }
  if (match.phase === 'freekick') {
    match.phaseT += dt;
    const taker = nearestTo(match.teams[match.foulInfo.side].players, match.ball.x, match.ball.y);
    if (!taker) {
      // The fouled team has no one left on the pitch: restart with the ball loose.
      match.ball.owner = null;
      match.phase = 'play';
      match.phaseT = 0;
      return match.events;
    }
    if (input.shoot) {
      match.ball.owner = taker;
      const aimY = input.mouse ? input.mouse.y : goalCenterY();
      doShoot(match, taker, aimY);
      match.phase = 'play';
      match.phaseT = 0;
    } else if (taker && input.pass) {
      match.ball.owner = taker;
      doPass(match, taker, taker.x + attackDir(match, taker.side) * 200, taker.y);
      match.phase = 'play';
      match.phaseT = 0;
    } else if (taker && taker.side !== match.playerSide && match.phaseT > 1.2) {
      match.ball.owner = taker;
      doShoot(match, taker);
      match.phase = 'play';
      match.phaseT = 0;
    } else if (taker && taker.side === match.playerSide && match.phaseT > 3) {
      // The player dawdled over the free kick: take it short automatically
      // so a match can never stall waiting for input.
      match.ball.owner = taker;
      doPass(match, taker, taker.x + attackDir(match, taker.side) * 200, taker.y);
      match.phase = 'play';
      match.phaseT = 0;
    }
    return match.events;
  }

  // Phase 'play'.
  match.clock += dt;
  if (match.half === 1 && match.clock >= HALF_SECONDS) { endHalf(match); return match.events; }
  if (match.half === 2 && match.clock >= HALF_SECONDS * 2) { endHalf(match); return match.events; }

  const controlled = match.controlled;
  if (input.switch && controlled) {
    const team = match.teams[match.playerSide];
    const mates = team.players.filter((p) => p !== controlled && !p.sentOff);
    const next = nearestTo(mates, match.ball.x, match.ball.y);
    if (next) match.controlled = next;
  }
  if (controlled && match.ball.owner === controlled) {
    const aimY = input.mouse ? input.mouse.y : undefined;
    if (input.pass) {
      const tx = input.mouse && input.move.mouse ? input.mouse.x : controlled.x + (input.move.mx || controlled.facing) * 200;
      const ty = input.mouse && input.move.mouse ? input.mouse.y : controlled.y + (input.move.my || 0) * 200;
      if (doPass(match, controlled, tx, ty)) match.events.push({ type: 'pass', player: controlled.name });
    } else if (input.shoot) {
      match.lastShooter = controlled.name;
      if (doShoot(match, controlled, aimY)) match.events.push({ type: 'shoot', player: controlled.name });
    }
  } else if (controlled && input.tackle) {
    tryTackle(match, controlled);
  }

  stepPlayers(match, dt, input);
  stepBall(match, dt);
  autoSwitch(match);
  if (match.ball.owner === null) checkBallOut(match);
  return match.events;
}

export { WEATHER };
