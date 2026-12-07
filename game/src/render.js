// All drawing: the pitch, the players, the dense HUD, and every menu screen
// (title, club select, season hub, result, season end). Immediate-mode buttons
// report their rectangles into app.hot so main.js can hit-test mouse clicks.
import { CANVAS_W, CANVAS_H, PITCH, GOAL_HALF, CLUBS, FORMATIONS, RATING_FORMULA, FREE_AGENTS } from './config.js';
import { tableOrder, positionOf, nextFixture, nextCupTie, clubName, seasonOver, championId } from './season.js';
import { clockText, matchMinute } from './match.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_CLUBS = 'clubs';
export const SCREEN_HUB = 'hub';
export const SCREEN_MATCH = 'match';
export const SCREEN_RESULT = 'result';
export const SCREEN_SEASON_END = 'seasonend';
export const SCREEN_HELP = 'help';

function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function createRenderer(canvas) {
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  // A fixed crowd: coloured dots in the stands, seeded by index so they never flicker.
  const crowd = [];
  for (let i = 0; i < 900; i += 1) {
    const side = i % 4;
    let x; let y;
    if (side === 0) { x = 8 + hash01(i) * (CANVAS_W - 16); y = 8 + hash01(i + 500) * 26; }
    else if (side === 1) { x = 8 + hash01(i) * (CANVAS_W - 16); y = CANVAS_H - 34 + hash01(i + 500) * 26; }
    else if (side === 2) { x = 6 + hash01(i + 500) * 22; y = 40 + hash01(i) * (CANVAS_H - 80); }
    else { x = CANVAS_W - 28 + hash01(i + 500) * 22; y = 40 + hash01(i) * (CANVAS_H - 80); }
    crowd.push({ x, y, c: ['#f5d76e', '#e74c3c', '#ecf0f1', '#3498db', '#e67e22', '#2ecc71'][i % 6], r: 1.6 + hash01(i + 900) * 1.8 });
  }
  // Rain streaks, positions from a fixed seed.
  const rain = [];
  for (let i = 0; i < 220; i += 1) rain.push({ x: hash01(i + 7) * CANVAS_W, y: hash01(i + 77) * CANVAS_H, l: 10 + hash01(i + 777) * 14, s: 500 + hash01(i + 7777) * 400 });

  function text(str, x, y, size, colour, align, weight) {
    ctx.fillStyle = colour || '#fff';
    ctx.font = `${weight || 'bold'} ${size}px system-ui, sans-serif`;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  function panel(x, y, w, h, fill, stroke) {
    ctx.fillStyle = fill || 'rgba(8, 20, 14, 0.88)';
    ctx.strokeStyle = stroke || 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
  }

  function button(app, id, x, y, w, h, label, opts) {
    const o = opts || {};
    const hover = app.mouse.x >= x && app.mouse.x <= x + w && app.mouse.y >= y && app.mouse.y <= y + h;
    const disabled = !!o.disabled;
    ctx.fillStyle = disabled ? '#3a3f45' : hover ? '#f5d76e' : (o.colour || '#1e8449');
    ctx.strokeStyle = hover && !disabled ? '#fff' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = hover && !disabled ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
    text(label, x + w / 2, y + h / 2 + 1, o.size || 17, disabled ? '#9aa0a6' : (o.textColour || '#fff'), 'center', 'bold');
    if (!disabled) app.hot.push({ id, x, y, w, h });
    return hover && !disabled;
  }

  function drawPitch(match) {
    // Stands with the crowd.
    ctx.fillStyle = '#12351d';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    for (const d of crowd) {
      const excited = match ? match.crowd : 0.4;
      ctx.fillStyle = d.c;
      ctx.globalAlpha = 0.55 + excited * 0.45;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Pitch stripes.
    const stripeW = PITCH.w / 12;
    for (let i = 0; i < 12; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#2e8b3a' : '#2a7f35';
      ctx.fillRect(PITCH.x + i * stripeW, PITCH.y, stripeW + 1, PITCH.h);
    }
    // Pitch markings.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    ctx.beginPath();
    ctx.moveTo(PITCH.x + PITCH.w / 2, PITCH.y);
    ctx.lineTo(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 62, 0, Math.PI * 2);
    ctx.stroke();
    // Penalty boxes, six-yard boxes, penalty spots, corner arcs.
    for (const left of [true, false]) {
      const bx = left ? PITCH.x : PITCH.x + PITCH.w;
      const s = left ? 1 : -1;
      ctx.strokeRect(left ? PITCH.x : PITCH.x + PITCH.w - 132, PITCH.y + PITCH.h / 2 - 118, 132, 236);
      ctx.strokeRect(left ? PITCH.x : PITCH.x + PITCH.w - 52, PITCH.y + PITCH.h / 2 - 74, 52, 148);
      ctx.beginPath();
      ctx.arc(bx + s * 92, PITCH.y + PITCH.h / 2, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      for (const top of [true, false]) {
        ctx.beginPath();
        ctx.arc(bx, top ? PITCH.y : PITCH.y + PITCH.h, 12, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Goals: white frames standing off the line.
    for (const left of [true, false]) {
      const gx = left ? PITCH.x - 14 : PITCH.x + PITCH.w;
      const gy = PITCH.y + PITCH.h / 2;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.strokeRect(gx, gy - GOAL_HALF, 14, GOAL_HALF * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 5; i += 1) {
        ctx.beginPath();
        ctx.moveTo(gx, gy - GOAL_HALF + (i * GOAL_HALF * 2) / 5);
        ctx.lineTo(gx + 14, gy - GOAL_HALF + (i * GOAL_HALF * 2) / 5);
        ctx.stroke();
      }
    }
  }

  function drawPlayer(p, isControlled, isHomeKit) {
    const club = p.side === 0 ? null : null;
    void club;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + 8, 11, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (isControlled) {
      ctx.strokeStyle = '#f5d76e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 17, 0, Math.PI * 2);
      ctx.stroke();
      // Direction arrow above the controlled player.
      ctx.fillStyle = '#f5d76e';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 26);
      ctx.lineTo(p.x - 6, p.y - 18);
      ctx.lineTo(p.x + 6, p.y - 18);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = p.colour;
    ctx.strokeStyle = p.trim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    text(String(p.no), p.x, p.y + 1, 12, '#fff', 'center');
    if (p.cards === 1) {
      ctx.fillStyle = '#f5d76e';
      ctx.fillRect(p.x + 10, p.y - 16, 7, 10);
    }
    if (p.sentOff) {
      ctx.strokeStyle = '#ff0000';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p.x - 8, p.y - 8);
      ctx.lineTo(p.x + 8, p.y + 8);
      ctx.moveTo(p.x + 8, p.y - 8);
      ctx.lineTo(p.x - 8, p.y + 8);
      ctx.stroke();
    }
    void isHomeKit;
  }

  function drawBall(match) {
    const b = match.ball;
    const sh = b.z * 0.7;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(b.x + 2, b.y + 5, 8, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(b.x, b.y - sh, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(b.x - 2, b.y - sh - 1, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(b.x + 3, b.y - sh + 2, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  const PLAYER_R = 11;
  const BALL_R = 7;

  function drawHud(app, match) {
    const home = match.home; const away = match.away;
    const minute = matchMinute(match);
    // Top bar.
    ctx.fillStyle = 'rgba(5, 16, 10, 0.94)';
    ctx.fillRect(0, 0, CANVAS_W, 96);
    ctx.fillStyle = home.colour;
    ctx.fillRect(24, 14, 46, 30);
    text(home.short, 30, 29, 20, '#fff', 'left');
    text(home.name, 82, 24, 19, '#fff', 'left');
    text(away.name, CANVAS_W - 82, 24, 19, '#fff', 'right');
    ctx.fillStyle = away.colour;
    ctx.fillRect(CANVAS_W - 70, 14, 46, 30);
    text(away.short, CANVAS_W - 64, 29, 20, '#fff', 'left');
    // Score, big and central.
    text(`${match.score[0]}  -  ${match.score[1]}`, CANVAS_W / 2, 30, 34, '#f5d76e', 'center');
    text(`BABAK ${match.half}  •  ${clockText(match)}  •  ${minute}'`, CANVAS_W / 2, 58, 15, '#d5dbdb', 'center');
    // Weather, crowd, season position.
    text(`${match.weather.label}  •  Penonton ${home.fans.toLocaleString('en-US')}  •  Liga #${app.season ? positionOf(app.season, app.season.clubId) : '-'} dari 6`, CANVAS_W / 2, 80, 13, '#aeb6bf', 'center');
    // Controlled player stamina + name.
    const c = match.controlled;
    if (c) {
      const bx = 24; const by = 56;
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(bx, by, 220, 10);
      ctx.fillStyle = c.fitness > 55 ? '#2ecc71' : c.fitness > 30 ? '#f39c12' : '#e74c3c';
      ctx.fillRect(bx, by, 220 * (c.fitness / 100), 10);
      text(`STAMINA  ${c.name} (#${c.no})  ${Math.round(c.fitness)}%`, bx, by + 22, 12, '#fff', 'left');
    }
    // Formula strip, right side.
    text(RATING_FORMULA, CANVAS_W - 24, 62, 12, '#f5d76e', 'right');
    text(`Gol ${match.score[0] + match.score[1]} • Tekel ${Object.values(match.stats.tackles).reduce((a, b) => a + b, 0)} • Kartu ${Object.values(match.stats.cards).reduce((a, b) => a + b, 0)}`, CANVAS_W - 24, 80, 12, '#d5dbdb', 'right');
    // Rain.
    if (match.weather.rain > 0) {
      ctx.strokeStyle = match.weather.rain === 2 ? 'rgba(174, 214, 241, 0.5)' : 'rgba(174, 214, 241, 0.3)';
      ctx.lineWidth = 1;
      const t = app.time * 0.9;
      for (const r of rain) {
        const y = ((r.y + t * r.s) % CANVAS_H);
        ctx.beginPath();
        ctx.moveTo(r.x, y);
        ctx.lineTo(r.x - 3, y + r.l);
        ctx.stroke();
      }
    }
  }

  function drawBanner(app, title, sub) {
    panel(CANVAS_W / 2 - 330, 250, 660, 130, 'rgba(5,16,10,0.92)', '#f5d76e');
    text(title, CANVAS_W / 2, 292, 44, '#f5d76e', 'center');
    if (sub) text(sub, CANVAS_W / 2, 336, 18, '#fff', 'center');
    void app;
  }

  function drawMatch(app) {
    const match = app.match;
    drawPitch(match);
    // Players, away team first so the home team draws on top.
    for (const team of [match.teams[1], match.teams[0]]) {
      for (const p of team.players) {
        p.colour = team.club.colour;
        p.trim = team.club.trim;
        drawPlayer(p, p === match.controlled && team.side === match.playerSide, true);
      }
    }
    drawBall(match);
    drawHud(app, match);
    // Phase banners.
    if (match.phase === 'kickoff' && match.phaseT < 0.9) {
      text(match.half === 1 ? 'KICK-OFF!  WASD bergerak • Spasi oper • X tembak • C tekel' : 'BABAK KEDUA DIMULAI', CANVAS_W / 2, 140, 20, '#fff', 'center');
    }
    if (match.goalFlash > 0.6) {
      drawBanner(app, 'GOOOL!', match.lastGoalScorer ? `${match.lastGoalScorer} mencetak gol!  ${match.home.short} ${match.score[0]}-${match.score[1]} ${match.away.short}` : '');
    } else if (match.phase === 'halftime') {
      drawBanner(app, 'BABAK PERTAMA USAI', `${match.home.short} ${match.score[0]}-${match.score[1]} ${match.away.short}  •  Tekan Spasi untuk babak kedua`);
      button(app, 'ht-continue', CANVAS_W / 2 - 110, 400, 220, 44, 'Lanjut Babak Kedua ▶');
    } else if (match.phase === 'freekick') {
      text('TENDANGAN BEBAS — X tembak ke arah mouse • Spasi oper pendek', CANVAS_W / 2, 140, 19, '#f5d76e', 'center');
    } else if (match.phase === 'penalties' && match.penalties) {
      drawPenalties(app, match);
    }
    // Mouse hint bar at the bottom.
    text('WASD/←↑→↓ gerak  •  Shift sprint  •  Spasi oper  •  X tembak  •  C tekel  •  Q ganti pemain  •  Klik mouse oper  •  Klik kanan tembak  •  P jeda  •  M suara', CANVAS_W / 2, CANVAS_H - 14, 13, 'rgba(255,255,255,0.75)', 'center');
    // Pause overlay.
    if (app.paused) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      drawBanner(app, 'JEDA', 'P untuk lanjut  •  M suara  •  Esc keluar ke hub musim');
      button(app, 'pause-resume', CANVAS_W / 2 - 110, 400, 220, 44, 'Lanjutkan ▶');
      button(app, 'pause-quit', CANVAS_W / 2 - 110, 454, 220, 44, 'Keluar ke Hub', { colour: '#922b21' });
    }
  }

  function drawPenalties(app, match) {
    const pen = match.penalties;
    const a = pen.kicks.filter((k) => k.side === 0 && k.scored).length;
    const b = pen.kicks.filter((k) => k.side === 1 && k.scored).length;
    panel(CANVAS_W / 2 - 300, 130, 600, 150, 'rgba(5,16,10,0.93)', '#f5d76e');
    text('ADU PENALTI', CANVAS_W / 2, 158, 26, '#f5d76e', 'center');
    text(`${match.home.short} ${a} - ${b} ${match.away.short}`, CANVAS_W / 2, 190, 22, '#fff', 'center');
    text(pen.kicks.map((k) => (k.scored ? '●' : '○')).join('  '), CANVAS_W / 2, 216, 18, '#d5dbdb', 'center');
    if (pen.state === 'aim') {
      const taking = match.teams[pen.turn].club.name;
      text(pen.turn === match.playerSide ? `Giliranmu, ${taking}! Arahkan mouse ke gawang, tekan X saat power pas.` : `${taking} bersiap menendang…`, CANVAS_W / 2, 244, 15, '#fff', 'center');
      // Power bar.
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(CANVAS_W / 2 - 140, 256, 280, 14);
      ctx.fillStyle = pen.power > 0.9 ? '#e74c3c' : '#2ecc71';
      ctx.fillRect(CANVAS_W / 2 - 140, 256, 280 * pen.power, 14);
      text('POWER', CANVAS_W / 2 - 150, 263, 12, '#fff', 'right');
    } else if (pen.state === 'run') {
      text(pen.lastResult || '', CANVAS_W / 2, 250, 24, pen.lastResult === 'GOL!' ? '#2ecc71' : '#e74c3c', 'center');
    }
    void app;
  }

  function drawTitle(app) {
    ctx.fillStyle = '#0b2413';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    drawPitch(null);
    ctx.fillStyle = 'rgba(4, 12, 7, 0.72)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    text('LIGA NUSANTARA', CANVAS_W / 2, 150, 72, '#f5d76e', 'center');
    text('MONSOON FOOTBALL  •  KARIR SEPAKBOLA 5-LAWAN-5', CANVAS_W / 2, 205, 22, '#ffffff', 'center');
    text('Enam klub Nusantara. Sepuluh ronde liga. Piala Pasar Malam. Hujan monsun, stamina,', CANVAS_W / 2, 250, 17, '#d5dbdb', 'center');
    text('taktik, kartu, pergantian, latihan dan transfer — menangkan liga, angkat trofi.', CANVAS_W / 2, 276, 17, '#d5dbdb', 'center');
    text(RATING_FORMULA, CANVAS_W / 2, 316, 15, '#f5d76e', 'center');
    const hasSave = !!app.save;
    button(app, 'title-new', CANVAS_W / 2 - 260, 360, 240, 54, '⚽  Karier Baru', { size: 19 });
    button(app, 'title-continue', CANVAS_W / 2 + 20, 360, 240, 54, 'Lanjutkan Karier', { size: 19, disabled: !hasSave });
    button(app, 'title-help', CANVAS_W / 2 - 130, 430, 260, 44, 'Cara Bermain', { colour: '#2c3e50', size: 17 });
    text('Keyboard + mouse  •  Offline  •  Skor, klasemen dan trofi tersimpan di browser ini', CANVAS_W / 2, 520, 14, '#aeb6bf', 'center');
    text('Klub fiktif, pemain fiktif — dibuat dengan cinta untuk sepakbola Indonesia.', CANVAS_W / 2, 548, 14, '#aeb6bf', 'center');
    text('v1.0  •  Liga Nusantara — Monsoon Football', CANVAS_W / 2, 690, 12, '#7f8c8d', 'center');
  }

  function drawClubs(app) {
    ctx.fillStyle = '#0b2413';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    text('PILIH KLUBMU', CANVAS_W / 2, 60, 40, '#f5d76e', 'center');
    text('Enam klub, satu trofi. Setiap klub punya skuad, warna dan suporter sendiri.', CANVAS_W / 2, 100, 16, '#d5dbdb', 'center');
    CLUBS.forEach((club, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 90 + col * 380;
      const y = 140 + row * 230;
      const hover = app.mouse.x >= x && app.mouse.x <= x + 340 && app.mouse.y >= y && app.mouse.y <= y + 200;
      panel(x, y, 340, 200, hover ? 'rgba(245, 215, 110, 0.16)' : 'rgba(8,20,14,0.9)', hover ? '#f5d76e' : 'rgba(255,255,255,0.18)');
      ctx.fillStyle = club.colour;
      ctx.beginPath();
      ctx.roundRect(x + 16, y + 16, 54, 54, 8);
      ctx.fill();
      text(club.short, x + 43, y + 45, 22, '#fff', 'center');
      text(club.name, x + 84, y + 34, 20, '#fff', 'left');
      text(`${club.city}  •  “${club.motto}”`, x + 84, y + 60, 13, '#d5dbdb', 'left');
      const avg = Math.round(club.players.reduce((s, p) => s + p.shoot + p.pace + p.pass, 0) / (club.players.length * 3));
      text(`Rating skuad ${avg}  •  Suporter ${club.fans.toLocaleString('en-US')}`, x + 16, y + 96, 14, '#f5d76e', 'left');
      const stars = club.players.slice(0, 3).map((p) => `${p.name} (${p.pos} ${p.shoot})`).join('  •  ');
      text('Bintang:', x + 16, y + 124, 13, '#aeb6bf', 'left');
      text(stars, x + 16, y + 146, 12, '#fff', 'left');
      app.hot.push({ id: `club-${club.id}`, x, y, w: 340, h: 200 });
    });
    button(app, 'clubs-back', 40, 640, 160, 44, '◀ Kembali', { colour: '#2c3e50' });
  }

  function drawHelp(app) {
    ctx.fillStyle = '#0b2413';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    panel(140, 60, 1000, 580, 'rgba(8,20,14,0.94)');
    text('CARA BERMAIN', CANVAS_W / 2, 104, 34, '#f5d76e', 'center');
    const lines = [
      ['GERAK', 'WASD / panah, atau tahan klik kiri mouse ke arah yang dituju.'],
      ['OPER', 'Spasi / Z — oper ke rekan searah gerakan. Klik kiri mouse — oper ke titik itu.'],
      ['TEMBAK', 'X — tembak ke gawang (arahkan dengan mouse). Klik kanan — tembak langsung.'],
      ['TEKEL', 'C — tekel geser ke arah lawan. Tekel dari belakang berisiko kartu!'],
      ['SPRINT', 'Shift — lari cepat, stamina terkuras. Stamina rendah = tembakan lemah.'],
      ['GANTI PEMAIN', 'Q — pindah kontrol ke rekan terdekat bola. Kontrol otomatis pindah saat bola lepas.'],
      ['JEDA', 'P — jeda. M — suara hidup/mati.'],
      ['PERTANDINGAN', '2 × 45 menit (3 menit nyata). Hujan monsun membuat bola lebih licin dan lambat.'],
      ['MUSIM', '10 ronde liga (menang 3 poin). Piala Pasar Malam: seri = adu penalti.'],
      ['TAKTIK', 'Formasi, pressing dan tempo mengubah cara timmu bergerak tanpa bola.'],
      ['LATIHAN & TRANSFER', 'Di antara ronde: 3 poin latihan untuk tembakan/oper/stamina, dan 1 transfer gratis.'],
      ['SKOR', RATING_FORMULA],
    ];
    let y = 150;
    for (const [k, v] of lines) {
      text(k, 180, y, 16, '#f5d76e', 'left');
      text(v, 340, y, 15, '#fff', 'left');
      y += 38;
    }
    button(app, 'help-back', CANVAS_W / 2 - 110, 580, 220, 44, 'Kembali');
  }

  function drawTableRows(app, season, x, y, w, highlightId) {
    const order = tableOrder(season);
    text('KLASEMEN LIGA NUSANTARA', x, y, 17, '#f5d76e', 'left');
    const cols = [['#', 0], ['KLUB', 40], ['M', 300], ['W', 340], ['D', 375], ['L', 410], ['GF', 450], ['GA', 490], ['GD', 530], ['PTS', 580]];
    let yy = y + 28;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, yy - 12, w, 24);
    for (const [label, cx] of cols) text(label, x + cx, yy, 13, '#aeb6bf', 'left');
    yy += 28;
    order.forEach((id, i) => {
      const t = season.table[id];
      const isMe = id === highlightId;
      if (isMe) { ctx.fillStyle = 'rgba(245, 215, 110, 0.18)'; ctx.fillRect(x, yy - 13, w, 26); }
      const c = clubName(id);
      text(String(i + 1), x, yy, 15, isMe ? '#f5d76e' : '#fff', 'left');
      text(c, x + 40, yy, 15, isMe ? '#f5d76e' : '#fff', 'left');
      text(String(t.p), x + 300, yy, 15, '#fff', 'left');
      text(String(t.w), x + 340, yy, 15, '#fff', 'left');
      text(String(t.d), x + 375, yy, 15, '#fff', 'left');
      text(String(t.l), x + 410, yy, 15, '#fff', 'left');
      text(String(t.gf), x + 450, yy, 15, '#fff', 'left');
      text(String(t.ga), x + 490, yy, 15, '#fff', 'left');
      text(String(t.gf - t.ga), x + 530, yy, 15, '#fff', 'left');
      text(String(t.pts), x + 580, yy, 16, isMe ? '#f5d76e' : '#fff', 'left');
      yy += 27;
    });
    return yy;
  }

  function drawHub(app) {
    const season = app.season;
    const club = clubName(season.clubId);
    ctx.fillStyle = '#0b2413';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    // Header.
    ctx.fillStyle = 'rgba(5,16,10,0.95)';
    ctx.fillRect(0, 0, CANVAS_W, 84);
    text('LIGA NUSANTARA', 28, 30, 28, '#f5d76e', 'left');
    text(`${club}  •  Ronde ${Math.min(season.round, 10)}/10  •  Posisi #${positionOf(season, season.clubId)} dari 6  •  ${season.table[season.clubId].pts} poin`, 28, 60, 15, '#fff', 'left');
    text(RATING_FORMULA, CANVAS_W - 28, 30, 13, '#f5d76e', 'right');
    text(`Poin latihan: ${season.training}  •  Transfer tersisa: ${season.transfersLeft}`, CANVAS_W - 28, 56, 13, '#d5dbdb', 'right');
    // Tabs.
    const tabs = [['table', 'Klasemen'], ['fixtures', 'Jadwal & Hasil'], ['tactics', 'Taktik'], ['train', 'Latihan'], ['transfer', 'Transfer'], ['cup', 'Piala']];
    tabs.forEach(([id, label], i) => {
      const x = 28 + i * 150;
      const active = app.hubTab === id;
      button(app, `tab-${id}`, x, 96, 140, 36, label, { colour: active ? '#b7950b' : '#2c3e50', size: 15 });
    });
    const y0 = 150;
    if (app.hubTab === 'table') {
      drawTableRows(app, season, 60, y0, 640, season.clubId);
      panel(760, y0, 460, 260, 'rgba(8,20,14,0.9)');
      text('TOP SKORER', 786, y0 + 26, 17, '#f5d76e', 'left');
      const scorers = Object.entries(season.topScorers).sort((a, b) => b[1] - a[1]).slice(0, 8);
      if (scorers.length === 0) text('Belum ada gol musim ini.', 786, y0 + 60, 15, '#d5dbdb', 'left');
      scorers.forEach(([name, g], i) => text(`${i + 1}. ${name} — ${g} gol`, 786, y0 + 60 + i * 26, 15, '#fff', 'left'));
      text('CATATAN MUSIM', 786, y0 + 300, 17, '#f5d76e', 'left');
      season.log.slice(-5).forEach((line, i) => text(line, 786, y0 + 330 + i * 22, 13, '#d5dbdb', 'left'));
    } else if (app.hubTab === 'fixtures') {
      text('JADWAL & HASIL', 60, y0, 17, '#f5d76e', 'left');
      let yy = y0 + 30;
      for (let r = 0; r < season.results.length; r += 1) {
        const res = season.results[r];
        const line = `R${res.round}  ${clubName(res.home)} ${res.homeGoals}-${res.awayGoals} ${clubName(res.away)}${res.cup ? '  (Piala)' : ''}`;
        text(line, 60, yy, 15, res.home === season.clubId || res.away === season.clubId ? '#f5d76e' : '#fff', 'left');
        yy += 26;
        if (yy > 560) break;
      }
      const next = nextFixture(season);
      if (next) {
        panel(760, y0, 460, 150, 'rgba(8,20,14,0.9)', '#f5d76e');
        text('PERTANDINGAN BERIKUTNYA', 786, y0 + 28, 16, '#f5d76e', 'left');
        text(`${clubName(next.home)} vs ${clubName(next.away)}`, 786, y0 + 62, 18, '#fff', 'left');
        const w = season.weather || { label: 'Cerah' };
        text(`Ronde ${season.round}  •  Prakiraan: ${w.label}`, 786, y0 + 92, 14, '#d5dbdb', 'left');
        text('Menang = 3 poin. Seri = 1 poin.', 786, y0 + 118, 13, '#aeb6bf', 'left');
      }
    } else if (app.hubTab === 'tactics') {
      text('TAKTIK TIM', 60, y0, 17, '#f5d76e', 'left');
      text('Formasi mengubah posisi awal dan cara timmu menyerang atau bertahan.', 60, y0 + 28, 14, '#d5dbdb', 'left');
      Object.entries(FORMATIONS).forEach(([key, f], i) => {
        const x = 60; const y = y0 + 60 + i * 64;
        const active = app.formation === key;
        button(app, `form-${key}`, x, y, 420, 48, `${f.name}  —  ${f.def} bek, ${f.mid} gelandang, ${f.fwd} penyerang`, { colour: active ? '#b7950b' : '#1e8449', size: 15 });
      });
      text('PRESSING', 560, y0 + 60, 16, '#f5d76e', 'left');
      ['Rendah', 'Sedang', 'Tinggi'].forEach((label, i) => {
        button(app, `press-${i}`, 560, y0 + 90 + i * 54, 180, 42, label, { colour: app.tactics.press === i ? '#b7950b' : '#2c3e50', size: 15 });
      });
      text('TEMPO', 780, y0 + 60, 16, '#f5d76e', 'left');
      ['Lambat', 'Normal', 'Cepat'].forEach((label, i) => {
        button(app, `tempo-${i}`, 780, y0 + 90 + i * 54, 180, 42, label, { colour: app.tactics.tempo === i ? '#b7950b' : '#2c3e50', size: 15 });
      });
      text('Pressing tinggi merebut bola lebih cepat tapi menguras stamina. Tempo cepat membuka ruang, tempo lambat menjaga bola.', 60, y0 + 340, 14, '#d5dbdb', 'left');
    } else if (app.hubTab === 'train') {
      text('LATIHAN SKUAD', 60, y0, 17, '#f5d76e', 'left');
      text(`Poin latihan tersedia: ${season.training}. Setiap poin menaikkan kemampuan seluruh skuad (+2).`, 60, y0 + 28, 14, '#d5dbdb', 'left');
      const items = [
        ['shoot', 'TEMBAKAN', 'Tembakan lebih keras dan akurat.'],
        ['pass', 'OPERAN', 'Operan lebih cepat dan tepat sasaran.'],
        ['fitness', 'KEBUGARAN', 'Stamina awal lebih tinggi, sprint lebih lama.'],
      ];
      items.forEach(([key, label, desc], i) => {
        const y = y0 + 70 + i * 76;
        panel(60, y, 700, 60, 'rgba(8,20,14,0.9)');
        text(label, 84, y + 20, 17, '#fff', 'left');
        text(desc, 84, y + 42, 13, '#aeb6bf', 'left');
        text(`+${season.trainingSpent[key] * 2}`, 620, y + 30, 18, '#f5d76e', 'left');
        button(app, `train-${key}`, 660, y + 10, 80, 40, '+ Latih', { disabled: season.training <= 0, size: 14 });
      });
      text('SKUAD', 820, y0, 17, '#f5d76e', 'left');
      app.squad.forEach((p, i) => {
        text(`#${p.no} ${p.name} (${p.pos})  —  PAC ${p.pace}  TEM ${p.shoot}  OPR ${p.pass}  STA ${p.stam}`, 820, y0 + 34 + i * 24, 13, '#fff', 'left');
      });
    } else if (app.hubTab === 'transfer') {
      text('BURSA TRANSFER — AGEN BEBAS', 60, y0, 17, '#f5d76e', 'left');
      text(`Transfer tersisa ronde ini: ${season.transfersLeft}. Tukar satu pemain skuadmu dengan agen bebas.`, 60, y0 + 28, 14, '#d5dbdb', 'left');
      FREE_AGENTS.forEach((fa, i) => {
        const y = y0 + 70 + i * 76;
        panel(60, y, 700, 60, 'rgba(8,20,14,0.9)');
        text(`#${fa.no} ${fa.name} (${fa.pos})`, 84, y + 20, 17, '#fff', 'left');
        text(`PAC ${fa.pace}  •  TEM ${fa.shoot}  •  OPR ${fa.pass}  •  STA ${fa.stam}`, 84, y + 42, 13, '#aeb6bf', 'left');
        button(app, `transfer-${i}`, 660, y + 10, 80, 40, 'Rekrut', { disabled: season.transfersLeft <= 0 || app.transferPick === null, size: 14 });
      });
      text('PILIH PEMAIN YANG DIGANTI:', 820, y0, 16, '#f5d76e', 'left');
      app.squad.forEach((p, i) => {
        const active = app.transferPick === i;
        button(app, `transfer-pick-${i}`, 820, y0 + 30 + i * 44, 360, 36, `#${p.no} ${p.name} (${p.pos})`, { colour: active ? '#b7950b' : '#2c3e50', size: 14 });
      });
    } else if (app.hubTab === 'cup') {
      text('PIALA PASAR MALAM — SISTEM GUGUR', 60, y0, 17, '#f5d76e', 'left');
      text('Seri setelah 90 menit langsung adu penalti. Juara piala tercatat di musimmu.', 60, y0 + 28, 14, '#d5dbdb', 'left');
      const b = season.cup.bracket;
      const stages = [['Perempat Final', b.qf], ['Semi Final', b.sf], ['Final', b.f ? [b.f] : []]];
      stages.forEach(([label, ties], si) => {
        const x = 60 + si * 400;
        text(label.toUpperCase(), x, y0 + 70, 16, '#f5d76e', 'left');
        (ties || []).forEach((tie, ti) => {
          if (!tie) return;
          const y = y0 + 100 + ti * 76;
          panel(x, y, 360, 60, 'rgba(8,20,14,0.9)', tie.played ? 'rgba(255,255,255,0.12)' : '#f5d76e');
          text(`${clubName(tie.home)} vs ${clubName(tie.away)}`, x + 16, y + 20, 15, '#fff', 'left');
          text(tie.played ? `Lolos: ${clubName(tie.winner)}` : 'Belum dimainkan', x + 16, y + 42, 13, tie.played ? '#2ecc71' : '#f5d76e', 'left');
        });
      });
      if (season.cup.champion) text(`🏆 Juara Piala Pasar Malam: ${clubName(season.cup.champion)}`, 60, y0 + 340, 20, '#f5d76e', 'left');
      else if (!season.cup.alive) text('Timmu sudah tersingkir dari piala musim ini.', 60, y0 + 340, 16, '#e74c3c', 'left');
    }
    // Bottom action bar.
    ctx.fillStyle = 'rgba(5,16,10,0.95)';
    ctx.fillRect(0, 620, CANVAS_W, 100);
    const cupTie = nextCupTie(season);
    const next = nextFixture(season);
    if (seasonOver(season)) {
      button(app, 'hub-finish', CANVAS_W / 2 - 150, 646, 300, 48, 'Lihat Hasil Akhir Musim 🏆', { size: 18 });
    } else if (cupTie) {
      button(app, 'hub-play-cup', CANVAS_W / 2 - 260, 646, 500, 48, `▶  Mainkan Piala: ${clubName(cupTie.home)} vs ${clubName(cupTie.away)}`, { size: 18 });
    } else if (next) {
      button(app, 'hub-play', CANVAS_W / 2 - 260, 646, 500, 48, `▶  Mainkan Ronde ${season.round}: ${clubName(next.home)} vs ${clubName(next.away)}`, { size: 18 });
    }
    button(app, 'hub-title', 28, 646, 150, 48, '◀ Menu Utama', { colour: '#2c3e50', size: 15 });
    if (app.message) text(app.message, CANVAS_W / 2, 612, 14, '#f5d76e', 'center');
  }

  function drawResult(app) {
    const r = app.result;
    ctx.fillStyle = '#0b2413';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    drawPitch(null);
    ctx.fillStyle = 'rgba(4, 12, 7, 0.75)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    panel(CANVAS_W / 2 - 400, 80, 800, 480, 'rgba(5,16,10,0.95)', '#f5d76e');
    const title = r.cup ? 'HASIL PIALA PASAR MALAM' : r.friendly ? 'HASIL — LAGA PERSAHABATAN' : `HASIL — RONDE ${r.round} LIGA NUSANTARA`;
    text(title, CANVAS_W / 2, 122, 24, '#f5d76e', 'center');
    text(`${r.homeName}`, CANVAS_W / 2 - 260, 180, 22, '#fff', 'center');
    text(`${r.homeGoals}  -  ${r.awayGoals}`, CANVAS_W / 2, 180, 40, '#f5d76e', 'center');
    text(`${r.awayName}`, CANVAS_W / 2 + 260, 180, 22, '#fff', 'center');
    text(r.outcome, CANVAS_W / 2, 224, 18, r.outcome.includes('Menang') ? '#2ecc71' : r.outcome.includes('Kalah') ? '#e74c3c' : '#f5d76e', 'center');
    if (r.penaltyScore) text(`Adu penalti ${r.penaltyScore}`, CANVAS_W / 2, 252, 16, '#fff', 'center');
    const scorers = r.scorers.filter(Boolean);
    text(scorers.length ? `Pencetak gol: ${scorers.join(', ')}` : 'Tidak ada gol.', CANVAS_W / 2, 284, 15, '#d5dbdb', 'center');
    text(`Rating pertandinganmu: ${r.rating}  (${RATING_FORMULA})`, CANVAS_W / 2, 316, 15, '#fff', 'center');
    text(`Posisi liga sekarang: #${r.position} dari 6  •  ${r.points} poin`, CANVAS_W / 2, 344, 15, '#fff', 'center');
    if (r.cupNote) text(r.cupNote, CANVAS_W / 2, 372, 15, '#f5d76e', 'center');
    text(r.friendly ? 'Laga persahabatan — latihan dan klasemen tidak berubah.' : 'Poin latihan +3. Gunakan di tab Latihan, lalu mainkan ronde berikutnya.', CANVAS_W / 2, 400, 14, '#aeb6bf', 'center');
    button(app, 'result-continue', CANVAS_W / 2 - 130, 440, 260, 48, 'Kembali ke Hub Musim ▶', { size: 17 });
    button(app, 'result-replay', CANVAS_W / 2 - 130, 498, 260, 40, 'Ulangi Pertandingan', { colour: '#2c3e50', size: 15 });
  }

  function drawSeasonEnd(app) {
    const season = app.season;
    const champ = championId(season);
    const me = season.clubId;
    const pos = positionOf(season, me);
    ctx.fillStyle = '#0b2413';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    drawPitch(null);
    ctx.fillStyle = 'rgba(4, 12, 7, 0.78)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    text('MUSIM SELESAI', CANVAS_W / 2, 90, 44, '#f5d76e', 'center');
    text(`🏆 Juara Liga Nusantara: ${clubName(champ)}`, CANVAS_W / 2, 140, 26, '#fff', 'center');
    if (champ === me) text('KAMU JUARA! Trofi liga milikmu. Suporter menyanyikan namamu di seluruh Nusantara.', CANVAS_W / 2, 176, 17, '#2ecc71', 'center');
    else text(`Timmu finis di posisi #${pos} dari 6 dengan ${season.table[me].pts} poin.`, CANVAS_W / 2, 176, 17, '#fff', 'center');
    if (season.cup.champion) text(`Juara Piala Pasar Malam: ${clubName(season.cup.champion)}`, CANVAS_W / 2, 206, 17, '#f5d76e', 'center');
    drawTableRows(app, season, CANVAS_W / 2 - 320, 240, 640, me);
    button(app, 'end-new-season', CANVAS_W / 2 - 170, 600, 340, 50, '▶  Mulai Musim Baru', { size: 18 });
    button(app, 'end-title', CANVAS_W / 2 - 170, 660, 340, 40, 'Menu Utama', { colour: '#2c3e50', size: 15 });
  }

  function draw(app) {
    app.hot = [];
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    if (app.screen === SCREEN_TITLE) drawTitle(app);
    else if (app.screen === SCREEN_CLUBS) drawClubs(app);
    else if (app.screen === SCREEN_HELP) drawHelp(app);
    else if (app.screen === SCREEN_HUB) drawHub(app);
    else if (app.screen === SCREEN_MATCH) drawMatch(app);
    else if (app.screen === SCREEN_RESULT) drawResult(app);
    else if (app.screen === SCREEN_SEASON_END) drawSeasonEnd(app);
    return app.hot;
  }

  return { draw, SCREEN_TITLE, SCREEN_CLUBS, SCREEN_HUB, SCREEN_MATCH, SCREEN_RESULT, SCREEN_SEASON_END, SCREEN_HELP };
}
