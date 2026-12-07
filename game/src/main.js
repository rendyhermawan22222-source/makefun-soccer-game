// Liga Nusantara — Monsoon Football: boot, the one loop, screens and clicks.
// ?shot=play|goal|start|end (with &seed=N) stages that scene instead of
// running the loop, paints it twice and sets window.__shotReady.
import { STEP, FORMATIONS, cloneSquad, clubById } from './config.js';
import { createMatch, stepMatch, substitute } from './match.js';
import {
  createSeason, nextFixture, nextCupTie, finishRound, finishCupTie, roundWeather,
  positionOf, seasonOver, saveSeason, loadSeason, clearSave, clubName,
} from './season.js';
import { createInput, ACTION_PASS, ACTION_SHOOT, ACTION_TACKLE, ACTION_SWITCH, ACTION_CONFIRM, ACTION_PAUSE, ACTION_SPRINT, ACTION_MUTE } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_TITLE, SCREEN_CLUBS, SCREEN_HUB, SCREEN_MATCH, SCREEN_RESULT, SCREEN_SEASON_END, SCREEN_HELP } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();

const app = {
  screen: SCREEN_TITLE,
  mouse: input.mouse,
  hot: [],
  time: 0,
  season: null,
  squad: null,
  formation: '2-1-1',
  tactics: { press: 1, tempo: 1 },
  hubTab: 'table',
  message: '',
  match: null,
  result: null,
  paused: false,
  save: loadSeason(),
  transferPick: null,
  matchKind: 'league', // league | cup | friendly
  cupTie: null,
  lastMatch: null,
  muted: false,
};

function announce(message) {
  status.textContent = message;
}

function applyTrainingToSquad() {
  if (!app.season || !app.squad) return;
  const spent = app.season.trainingSpent;
  for (const p of app.squad) {
    p.shoot += spent.shoot * 2;
    p.pass += spent.pass * 2;
    p.stam += spent.fitness * 2;
    p.fitnessBonus = spent.fitness * 2;
  }
}

function startNewSeason(clubId) {
  const s = Math.floor(Math.random() * 1000000000);
  app.season = createSeason(clubId, s);
  app.squad = cloneSquad(clubById(clubId));
  app.formation = '2-1-1';
  app.tactics = { press: 1, tempo: 1 };
  app.hubTab = 'table';
  app.message = `Selamat datang, ${clubName(clubId)}! Ronde 1 menantimu.`;
  saveSeason(app.season);
  app.screen = SCREEN_HUB;
  announce(`Karier baru dengan ${clubName(clubId)}. Ronde 1.`);
}

function loadExistingSeason() {
  const saved = loadSeason();
  if (!saved) return;
  app.season = saved;
  app.squad = cloneSquad(clubById(saved.clubId));
  // Re-apply training the save recorded (the squad is rebuilt from the club).
  applyTrainingToSquad();
  app.screen = SCREEN_HUB;
  announce(`Karier dilanjutkan. Ronde ${saved.round}.`);
}

function startMatch() {
  const season = app.season;
  const cupTie = nextCupTie(season);
  const fixture = cupTie ? null : nextFixture(season);
  if (!cupTie && !fixture) return;
  const homeId = cupTie ? cupTie.home : fixture.home;
  const awayId = cupTie ? cupTie.away : fixture.away;
  const playerSide = homeId === season.clubId ? 0 : 1;
  const weather = roundWeather(season);
  season.weather = weather;
  const homeClub = clubById(homeId);
  const awayClub = clubById(awayId);
  const homeSquad = homeId === season.clubId ? app.squad : cloneSquad(homeClub);
  const awaySquad = awayId === season.clubId ? app.squad : cloneSquad(awayClub);
  app.match = createMatch({
    home: homeClub, away: awayClub,
    homeSquad, awaySquad,
    weather, cup: !!cupTie, seed: season.seed * 31 + season.round,
    playerSide,
    formation: FORMATIONS[app.formation],
    tactics: app.tactics,
  });
  app.matchKind = cupTie ? 'cup' : 'league';
  app.cupTie = cupTie;
  app.lastMatch = { homeId, awayId, cup: !!cupTie };
  app.paused = false;
  app.screen = SCREEN_MATCH;
  audio.unlock();
  announce(`Pertandingan dimulai: ${homeClub.name} lawan ${awayClub.name}. Cuaca: ${weather.label}.`);
}

/** A friendly replay of the last fixture: same teams, no effect on the season. */
function startFriendlyReplay() {
  const last = app.lastMatch;
  if (!last) return;
  const season = app.season;
  const playerSide = last.homeId === season.clubId ? 0 : 1;
  const weather = roundWeather(season);
  const homeClub = clubById(last.homeId);
  const awayClub = clubById(last.awayId);
  const homeSquad = last.homeId === season.clubId ? app.squad : cloneSquad(homeClub);
  const awaySquad = last.awayId === season.clubId ? app.squad : cloneSquad(awayClub);
  app.match = createMatch({
    home: homeClub, away: awayClub,
    homeSquad, awaySquad,
    weather, cup: false, seed: season.seed * 77 + season.round,
    playerSide,
    formation: FORMATIONS[app.formation],
    tactics: app.tactics,
  });
  app.matchKind = 'friendly';
  app.cupTie = null;
  app.paused = false;
  app.screen = SCREEN_MATCH;
  audio.unlock();
  announce(`Laga persahabatan: ${homeClub.name} lawan ${awayClub.name}.`);
}

/** Auto-substitutions at half-time: a spent starter makes way for fresh legs. */
function autoSubs(match) {
  for (const team of match.teams) {
    for (let i = 0; i < team.players.length; i += 1) {
      const p = team.players[i];
      if (p.pos !== 'GK' && p.fitness < 35 && team.bench.length > 0 && match.subsUsed[team.side] < 3) {
        substitute(match, team.side, i, 0);
      }
    }
  }
}

function ratingFor(match) {
  const names = new Set(match.teams[match.playerSide].players.map((p) => p.name));
  const goals = Object.entries(match.stats.goals).filter(([n]) => names.has(n)).reduce((a, [, v]) => a + v, 0);
  const tackles = Object.entries(match.stats.tackles).filter(([n]) => names.has(n)).reduce((a, [, v]) => a + v, 0);
  const cards = Object.entries(match.stats.cards).filter(([n]) => names.has(n)).reduce((a, [, v]) => a + v, 0);
  return goals * 10 + tackles * 2 - cards * 5;
}

function finishMatch() {
  const match = app.match;
  if (!match || match._resultDone) return;
  match._resultDone = true;
  const season = app.season;
  const playerSide = match.playerSide;
  const forGoals = match.score[playerSide];
  const againstGoals = match.score[1 - playerSide];
  const pen = match.penalties;
  const penaltyScore = pen && pen.done
    ? `${pen.kicks.filter((k) => k.side === 0 && k.scored).length}-${pen.kicks.filter((k) => k.side === 1 && k.scored).length}`
    : null;
  const won = match.winner === playerSide;
  const drawn = match.winner === null;
  const outcome = won ? 'Menang! +3 poin untuk timmu.' : drawn ? 'Seri. 1 poin diamankan.' : 'Kalah. Bangkit di ronde berikutnya.';
  let cupNote = null;
  if (app.matchKind === 'cup' && app.cupTie) {
    const isHome = app.cupTie.home === season.clubId;
    const hg = isHome ? forGoals : againstGoals;
    const ag = isHome ? againstGoals : forGoals;
    const winner = finishCupTie(season, app.cupTie, hg, ag, pen && pen.done ? match.winner : null);
    cupNote = winner === season.clubId
      ? 'Lolos ke babak piala berikutnya! 🏆'
      : 'Tersingkir dari Piala Pasar Malam musim ini.';
  } else if (app.matchKind === 'friendly') {
    cupNote = 'Laga persahabatan — tidak memengaruhi klasemen.';
  } else {
    finishRound(season, forGoals, againstGoals, match.scorers[playerSide]);
  }
  saveSeason(season);
  app.result = {
    round: season.round - 1,
    homeName: match.home.name,
    awayName: match.away.name,
    homeGoals: match.score[0],
    awayGoals: match.score[1],
    scorers: match.scorers.flat(),
    outcome,
    rating: ratingFor(match),
    position: positionOf(season, season.clubId),
    points: season.table[season.clubId].pts,
    cup: app.matchKind === 'cup',
    friendly: app.matchKind === 'friendly',
    penaltyScore,
    cupNote,
  };
  app.screen = SCREEN_RESULT;
  audio.whistle(true);
  announce(`Pertandingan usai: ${match.home.short} ${match.score[0]}-${match.score[1]} ${match.away.short}. ${outcome}`);
}

function handleMatchEvents(events) {
  for (const e of events) {
    if (e.type === 'goal') {
      audio.goalCheer();
      announce(`GOOOL! ${e.scorer || ''} — skor ${app.match.score[0]}-${app.match.score[1]}.`);
    } else if (e.type === 'save') {
      audio.setCrowd(0.12);
      announce(`Penyelamatan gemilang oleh ${e.player}!`);
    } else if (e.type === 'yellow') {
      audio.whistle(false);
      announce(`Kartu kuning untuk ${e.player}.`);
    } else if (e.type === 'red') {
      audio.whistle(false);
      announce(`Kartu merah! ${e.player} diusir dari lapangan.`);
    } else if (e.type === 'foul') {
      audio.whistle(false);
      announce(`Pelanggaran oleh ${e.player}.`);
    } else if (e.type === 'halftime') {
      audio.whistle(false);
      autoSubs(app.match);
      announce('Babak pertama usai.');
    } else if (e.type === 'penalties') {
      announce('Seri! Adu penalti menentukan pemenang.');
    } else if (e.type === 'fulltime') {
      // finishMatch runs once the phase settles.
    }
  }
}

function stepGame(dt, actions) {
  const match = app.match;
  if (!match) return;
  if (app.paused) return;
  const move = input.moveDirection();
  const stepInput = {
    move,
    pass: !!(actions & ACTION_PASS),
    shoot: !!(actions & ACTION_SHOOT),
    tackle: !!(actions & ACTION_TACKLE),
    switch: !!(actions & ACTION_SWITCH),
    sprint: !!(actions & ACTION_SPRINT),
    mouse: { x: input.mouse.x, y: input.mouse.y },
  };
  const events = stepMatch(match, dt, stepInput);
  handleMatchEvents(events);
  if (match.finished && match.phase === 'fulltime') finishMatch();
}

function clickHot(id) {
  const m = app.match;
  switch (id) {
    case 'title-new': app.screen = SCREEN_CLUBS; audio.click(); break;
    case 'title-continue': loadExistingSeason(); audio.click(); break;
    case 'title-help': app.screen = SCREEN_HELP; audio.click(); break;
    case 'help-back': app.screen = SCREEN_TITLE; audio.click(); break;
    case 'clubs-back': app.screen = SCREEN_TITLE; audio.click(); break;
    case 'hub-play': startMatch(); audio.click(); break;
    case 'hub-play-cup': startMatch(); audio.click(); break;
    case 'hub-finish': app.screen = SCREEN_SEASON_END; audio.click(); break;
    case 'hub-title': app.screen = SCREEN_TITLE; app.save = loadSeason(); audio.click(); break;
    case 'result-continue':
      app.screen = seasonOver(app.season) ? SCREEN_SEASON_END : SCREEN_HUB;
      app.hubTab = 'table';
      audio.click();
      break;
    case 'result-replay': startFriendlyReplay(); audio.click(); break;
    case 'end-new-season': clearSave(); app.save = null; app.screen = SCREEN_CLUBS; audio.click(); break;
    case 'end-title': app.screen = SCREEN_TITLE; app.save = loadSeason(); audio.click(); break;
    case 'ht-continue':
      if (m && m.phase === 'halftime') { m.phase = 'kickoff'; m.phaseT = 0; }
      audio.click();
      break;
    case 'pause-resume': app.paused = false; audio.click(); break;
    case 'pause-quit': app.paused = false; app.screen = SCREEN_HUB; audio.click(); break;
    default:
      if (id.startsWith('club-')) { startNewSeason(id.slice(5)); audio.click(); }
      else if (id.startsWith('tab-')) { app.hubTab = id.slice(4); audio.click(); }
      else if (id.startsWith('form-')) { app.formation = id.slice(5); audio.click(); }
      else if (id.startsWith('press-')) { app.tactics.press = Number(id.slice(6)); audio.click(); }
      else if (id.startsWith('tempo-')) { app.tactics.tempo = Number(id.slice(6)); audio.click(); }
      else if (id.startsWith('train-')) {
        const key = id.slice(6);
        if (app.season.training > 0) {
          app.season.training -= 1;
          app.season.trainingSpent[key] += 1;
          applyTrainingToSquad();
          saveSeason(app.season);
          app.message = `Latihan ${key} +2 untuk seluruh skuad!`;
          audio.click();
        }
      } else if (id.startsWith('transfer-pick-')) {
        app.transferPick = Number(id.slice(14));
        audio.click();
      }
      // 'transfer-N' (recruit) is handled in handleClick via doTransfer.
      break;
  }
}

function doTransfer(faIndex) {
  const season = app.season;
  if (!season || season.transfersLeft <= 0 || app.transferPick === null) return;
  const faList = [
    { name: 'Doni Kurniawan', no: 14, pos: 'FWD', pace: 83, shoot: 78, pass: 70, stam: 76 },
    { name: 'Agus Setiawan', no: 15, pos: 'MID', pace: 77, shoot: 64, pass: 84, stam: 82 },
    { name: 'Budi Hartono', no: 16, pos: 'DEF', pace: 74, shoot: 52, pass: 70, stam: 85 },
    { name: 'Eko Saputro', no: 17, pos: 'GK', pace: 58, shoot: 40, pass: 64, stam: 78 },
  ];
  const fa = faList[faIndex];
  if (!fa) return;
  const out = app.squad[app.transferPick];
  app.squad[app.transferPick] = { ...fa, fitness: 100, goals: 0, assists: 0, tackles: 0, cards: 0 };
  season.transfersLeft -= 1;
  season.log.push(`Transfer: ${fa.name} masuk, ${out.name} keluar.`);
  app.message = `${fa.name} bergabung! ${out.name} dilepas.`;
  app.transferPick = null;
  saveSeason(season);
  audio.click();
}

function handleClick() {
  // A mouse click first hits a button (if any), otherwise it is a game action.
  const mx = input.mouse.x; const my = input.mouse.y;
  for (const rect of app.hot) {
    if (mx >= rect.x && mx <= rect.x + rect.w && my >= rect.y && my <= rect.y + rect.h) {
      input.mouse.clicked = false;
      if (rect.id.startsWith('transfer-') && !rect.id.startsWith('transfer-pick-')) {
        doTransfer(Number(rect.id.slice(9)));
      } else {
        clickHot(rect.id);
      }
      return true;
    }
  }
  return false;
}

function runShot(name) {
  const scene = stageShot(name, app, seed);
  let painted = 0;
  function paint() {
    renderer.draw(app);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
  return scene;
}

function runGame() {
  let last = performance.now();
  let accumulator = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    app.time += dt;
    const clicked = input.mouse.clicked;
    let actions = input.takeActions();
    if (clicked) handleClick();
    if (actions & ACTION_MUTE) {
      app.muted = audio.toggleMute();
      app.message = app.muted ? 'Suara dimatikan (M).' : 'Suara dihidupkan (M).';
    }
    if (actions & ACTION_PAUSE) {
      if (app.screen === SCREEN_MATCH) {
        if (app.match && app.match.phase === 'halftime') {
          app.match.phase = 'kickoff';
          app.match.phaseT = 0;
        } else {
          app.paused = !app.paused;
        }
      } else if (app.screen === SCREEN_HUB) {
        app.screen = SCREEN_TITLE;
        app.save = loadSeason();
      }
    }
    if (actions & ACTION_CONFIRM) {
      if (app.screen === SCREEN_TITLE) {
        if (app.save) loadExistingSeason();
        else app.screen = SCREEN_CLUBS;
      } else if (app.screen === SCREEN_HUB && app.hubTab === 'table') {
        // Enter starts the next match from the hub.
        if (!seasonOver(app.season)) startMatch();
      } else if (app.screen === SCREEN_RESULT) {
        app.screen = seasonOver(app.season) ? SCREEN_SEASON_END : SCREEN_HUB;
      } else if (app.screen === SCREEN_SEASON_END) {
        app.screen = SCREEN_TITLE;
      }
    }
    if (app.screen === SCREEN_MATCH) {
      accumulator += dt;
      while (accumulator >= STEP) {
        stepGame(STEP, actions);
        accumulator -= STEP;
        // Actions are edge-triggered: consume them on the first step only.
        actions = 0;
      }
      // A live crowd bed while a match runs.
      audio.setCrowd(app.match ? 0.03 + app.match.crowd * 0.05 : 0);
    }
    renderer.draw(app);
  }

  announce('Liga Nusantara. Pilih Karier Baru atau Lanjutkan Karier.');
  requestAnimationFrame(frame);
}

// Debug/testing hooks (also used by the screenshot driver).
window.__liga = {
  app,
  screen: () => app.screen,
  match: () => (app.match ? { score: [...app.match.score], clock: app.match.clock, phase: app.match.phase, finished: app.match.finished } : null),
  startMatch,
  finishMatch,
  /** Advance the live match by N seconds of game time, synchronously. */
  stepSeconds(seconds) {
    const m = app.match;
    if (!m) return null;
    const steps = Math.floor(seconds / STEP);
    for (let i = 0; i < steps; i += 1) {
      if (m.finished && m.phase === 'fulltime') break;
      stepGame(STEP, 0); // stepGame calls finishMatch once when the match ends
    }
    return { score: [...m.score], clock: m.clock, phase: m.phase, finished: m.finished };
  },
};

if (shot) runShot(shot);
else runGame();
