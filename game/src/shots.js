// Staged screenshot scenes behind ?shot=play|goal|start|end (with &seed=N).
// Each scene plays the real match engine forward from a fresh match with a
// simple autopilot (chase the ball, pass when pressed, shoot when close), so
// the frame is what a real game looks like and the same seed always gives
// the same frame. The goal scene falls back to a scripted goal if the
// autopilot has not scored by its limit.
import { PITCH, GOAL_HALF, WEATHER, CLUBS, cloneSquad, FORMATIONS } from './config.js';
import { createMatch, stepMatch } from './match.js';
import { createSeason, finishRound } from './season.js';
import { SCREEN_TITLE, SCREEN_MATCH, SCREEN_RESULT } from './render.js';

function makeDemoMatch(seed, weatherId) {
  const weather = WEATHER.find((w) => w.id === weatherId) || WEATHER[2];
  return createMatch({
    home: CLUBS[0], away: CLUBS[1],
    homeSquad: cloneSquad(CLUBS[0]), awaySquad: cloneSquad(CLUBS[1]),
    weather, cup: false, seed,
    playerSide: 0,
    formation: FORMATIONS['2-1-1'],
    tactics: { press: 1, tempo: 1 },
  });
}

/** The autopilot's input for one step: chase, pass, shoot, tackle. */
function autopilotInput(match) {
  const ball = match.ball;
  const me = match.controlled;
  const input = {
    move: { mx: 0, my: 0, mouse: false },
    pass: false, shoot: false, tackle: false, switch: false, sprint: false,
    mouse: { x: 640, y: 360 },
  };
  if (!me) return input;
  const goalX = match.half === 1 ? PITCH.x + PITCH.w : PITCH.x;
  const distGoal = Math.hypot(goalX - me.x, (PITCH.y + PITCH.h / 2) - me.y);
  if (ball.owner === me) {
    // Dribble toward goal; pass when pressed, shoot when in range.
    const opp = match.teams[1].players.reduce((best, o) => {
      const d = Math.hypot(o.x - me.x, o.y - me.y);
      return !best || d < best.d ? { p: o, d } : best;
    }, null);
    if (distGoal < 280) {
      input.shoot = true;
      // Aim for a corner, like a human would — not straight at the keeper.
      const corner = match.rng.next() < 0.5 ? -42 : 42;
      input.mouse = { x: goalX, y: PITCH.y + PITCH.h / 2 + corner };
    } else if (opp && opp.d < 40) {
      input.pass = true;
      input.move = { mx: 1, my: 0, mouse: false };
    } else {
      const dx = goalX - me.x; const dy = (PITCH.y + PITCH.h / 2) - me.y;
      const len = Math.hypot(dx, dy) || 1;
      input.move = { mx: dx / len, my: dy / len, mouse: false };
      input.sprint = distGoal > 380;
    }
  } else if (ball.owner && ball.owner.side !== me.side) {
    // Chase the carrier and tackle when close.
    const c = ball.owner;
    const dx = c.x - me.x; const dy = c.y - me.y;
    const len = Math.hypot(dx, dy) || 1;
    input.move = { mx: dx / len, my: dy / len, mouse: false };
    input.sprint = len > 150;
    if (len < 32) input.tackle = true;
  } else {
    // Chase a loose ball.
    const dx = ball.x - me.x; const dy = ball.y - me.y;
    const len = Math.hypot(dx, dy) || 1;
    input.move = { mx: dx / len, my: dy / len, mouse: false };
    input.sprint = len > 200;
  }
  return input;
}

function runFor(match, seconds) {
  const steps = Math.floor(seconds / (1 / 60));
  for (let i = 0; i < steps; i += 1) {
    if (match.finished) break;
    stepMatch(match, 1 / 60, autopilotInput(match));
  }
  return match;
}

function scriptGoal(match, scorerName) {
  // A goal that is guaranteed to read: ball in the net, banner up, 67th minute.
  match.score[0] = 2; match.score[1] = 1;
  match.clock = 134; // 67 minutes
  match.half = 2;
  match.phase = 'goal';
  match.phaseT = 0;
  match.goalFlash = 1;
  match.lastGoalScorer = scorerName;
  const b = match.ball;
  b.x = PITCH.x + PITCH.w - 4;
  b.y = PITCH.y + PITCH.h / 2 + 8;
  b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0;
  b.owner = null;
  match.scorers[0] = ['Raka Pratama', scorerName];
  return match;
}

/**
 * Set `app` to the named scene and return the screen to draw.
 * start: the title screen. play: a mid-match frame. goal: the GOAL banner.
 * end: the full-time result screen after a simulated match.
 */
export function stageShot(name, app, seed) {
  const s = Number.isInteger(seed) ? seed : 7;
  if (name === 'start') {
    app.screen = SCREEN_TITLE;
    return { screen: SCREEN_TITLE };
  }
  if (name === 'play') {
    const match = makeDemoMatch(s, 'monsun');
    runFor(match, 82); // about minute 41, second half of the first half
    match.phase = 'play';
    match.goalFlash = 0;
    app.match = match;
    app.season = createSeason('garuda', s);
    app.season.round = 4;
    app.screen = SCREEN_MATCH;
    return { screen: SCREEN_MATCH };
  }
  if (name === 'goal') {
    const match = makeDemoMatch(s + 1, 'gerimis');
    runFor(match, 200);
    if (match.score[0] + match.score[1] === 0 || match.goalFlash < 0.5) {
      scriptGoal(match, 'Raka Pratama');
    }
    app.match = match;
    app.season = createSeason('garuda', s);
    app.season.round = 6;
    app.screen = SCREEN_MATCH;
    return { screen: SCREEN_MATCH };
  }
  // end: simulate a whole match, then show its result screen.
  const match = makeDemoMatch(s + 2, 'cerah');
  runFor(match, 400);
  const season = createSeason('garuda', s);
  season.weather = match.weather;
  const forGoals = match.score[0];
  const againstGoals = match.score[1];
  const rating = forGoals * 10 + 4;
  finishRound(season, forGoals, againstGoals, match.scorers[0]);
  app.season = season;
  app.match = match;
  app.result = {
    round: 1,
    homeName: match.home.name,
    awayName: match.away.name,
    homeGoals: forGoals,
    awayGoals: againstGoals,
    scorers: match.scorers[0],
    outcome: forGoals > againstGoals ? 'Menang! +3 poin untuk Garuda Muda FC.' : forGoals < againstGoals ? 'Kalah. Bangkit di ronde berikutnya.' : 'Seri. 1 poin diamankan.',
    rating,
    position: 3,
    points: season.table.garuda.pts,
    cup: false,
    penaltyScore: null,
    cupNote: null,
  };
  app.screen = SCREEN_RESULT;
  return { screen: SCREEN_RESULT };
}
