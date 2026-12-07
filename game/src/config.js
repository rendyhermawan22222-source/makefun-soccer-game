// Liga Nusantara — Monsoon Football: constants, clubs, players and tactics.
// Every club, player and competition name here is invented for this game.
export const CANVAS_W = 1280;
export const CANVAS_H = 720;
export const PITCH = { x: 40, y: 104, w: 1200, h: 556 };
export const GOAL_HALF = 52; // half-height of the goal mouth, in pitch units
export const STEP = 1 / 60;
export const HALF_SECONDS = 90; // real seconds per half: a full match is 3 minutes, 90 game-minutes
export const MATCH_MINUTES = 90;

/** Score formula shown on the HUD: goals, assists, tackles and cards shape the rating. */
export const RATING_FORMULA = 'RATING = GOL\u00D710 + ASSIST\u00D76 + TEKEL\u00D72 \u2212 KARTU\u00D75';

export const WEATHER = [
  { id: 'cerah', name: 'CERAH', rain: 0, drag: 1.05, label: 'Cerah \u2600', ballBoost: 1.0 },
  { id: 'gerimis', name: 'GERIMIS', rain: 1, drag: 1.25, label: 'Gerimis', ballBoost: 0.97 },
  { id: 'monsun', name: 'HUJAN MONSUN', rain: 2, drag: 1.5, label: 'Hujan Monsun', ballBoost: 0.92 },
];

export const FORMATIONS = {
  '2-1-1': { name: '2-1-1 Seimbang', def: 2, mid: 1, fwd: 1, press: 0.5, attack: 0.5 },
  '1-2-1': { name: '1-2-1 Menyerang', def: 1, mid: 2, fwd: 1, press: 0.7, attack: 0.8 },
  '3-0-1': { name: '3-0-1 Bertahan', def: 3, mid: 0, fwd: 1, press: 0.3, attack: 0.25 },
  '1-1-2': { name: '1-1-2 Total', def: 1, mid: 1, fwd: 2, press: 0.85, attack: 0.9 },
};

export const TACTICS = {
  press: ['Rendah', 'Sedang', 'Tinggi'],
  tempo: ['Lambat', 'Normal', 'Cepat'],
};

/** Six invented Nusantara clubs. No real club, player or league names are used. */
export const CLUBS = [
  {
    id: 'garuda', name: 'Garuda Muda FC', short: 'GRD', city: 'Jakarta', colour: '#d92626', trim: '#ffffff',
    motto: 'Si Muda Garuda', fans: 41200,
    players: [
      { name: 'Raka Pratama', no: 9, pos: 'FWD', pace: 84, shoot: 82, pass: 74, stam: 80 },
      { name: 'Bima Aditya', no: 10, pos: 'FWD', pace: 78, shoot: 76, pass: 85, stam: 77 },
      { name: 'Dimas Anggara', no: 7, pos: 'MID', pace: 80, shoot: 68, pass: 82, stam: 84 },
      { name: 'Fajar Nugroho', no: 4, pos: 'DEF', pace: 72, shoot: 55, pass: 70, stam: 82 },
      { name: 'Agus Wijaya', no: 3, pos: 'DEF', pace: 70, shoot: 50, pass: 66, stam: 80 },
      { name: 'Slamet Riyadi', no: 1, pos: 'GK', pace: 55, shoot: 40, pass: 60, stam: 75 },
      { name: 'Yoga Saputra', no: 11, pos: 'FWD', pace: 86, shoot: 70, pass: 68, stam: 74 },
      { name: 'Eko Purnomo', no: 8, pos: 'MID', pace: 74, shoot: 62, pass: 78, stam: 86 },
    ],
  },
  {
    id: 'naga', name: 'Naga Laut United', short: 'NGL', city: 'Surabaya', colour: '#0e7c7b', trim: '#ffd23f',
    motto: 'Naga dari Laut', fans: 38500,
    players: [
      { name: 'Rizky Ramadhan', no: 9, pos: 'FWD', pace: 82, shoot: 80, pass: 72, stam: 78 },
      { name: 'Andi Kurnia', no: 10, pos: 'MID', pace: 76, shoot: 70, pass: 86, stam: 80 },
      { name: 'Putra Mahesa', no: 7, pos: 'FWD', pace: 85, shoot: 74, pass: 70, stam: 76 },
      { name: 'Joko Susilo', no: 5, pos: 'DEF', pace: 71, shoot: 52, pass: 68, stam: 84 },
      { name: 'Hendra Gunawan', no: 2, pos: 'DEF', pace: 73, shoot: 54, pass: 65, stam: 81 },
      { name: 'Dedi Supriadi', no: 1, pos: 'GK', pace: 54, shoot: 38, pass: 58, stam: 76 },
      { name: 'Fikri Hidayat', no: 11, pos: 'FWD', pace: 83, shoot: 72, pass: 66, stam: 72 },
      { name: 'Tono Prasetyo', no: 6, pos: 'MID', pace: 75, shoot: 60, pass: 76, stam: 85 },
    ],
  },
  {
    id: 'harimau', name: 'Harimau Selatan', short: 'HRS', city: 'Bandung', colour: '#e67e22', trim: '#1a1a1a',
    motto: 'Auman dari Selatan', fans: 35400,
    players: [
      { name: 'Gilang Ramadhan', no: 9, pos: 'FWD', pace: 83, shoot: 81, pass: 71, stam: 79 },
      { name: 'Rian Firmansyah', no: 8, pos: 'MID', pace: 77, shoot: 66, pass: 84, stam: 82 },
      { name: 'Ilham Maulana', no: 7, pos: 'FWD', pace: 81, shoot: 73, pass: 72, stam: 75 },
      { name: 'Asep Saepudin', no: 4, pos: 'DEF', pace: 72, shoot: 55, pass: 67, stam: 83 },
      { name: 'Dadan Hidayat', no: 3, pos: 'DEF', pace: 69, shoot: 51, pass: 64, stam: 80 },
      { name: 'Udin Saefudin', no: 1, pos: 'GK', pace: 56, shoot: 42, pass: 59, stam: 74 },
      { name: 'Wahyu Hidayat', no: 11, pos: 'MID', pace: 78, shoot: 64, pass: 79, stam: 83 },
      { name: 'Yusuf Maulana', no: 2, pos: 'DEF', pace: 74, shoot: 50, pass: 66, stam: 82 },
    ],
  },
  {
    id: 'elang', name: 'Elang Borneo', short: 'ELB', city: 'Balikpapan', colour: '#f1c40f', trim: '#111111',
    motto: 'Terbang Tinggi', fans: 29800,
    players: [
      { name: 'Arif Rahman', no: 9, pos: 'FWD', pace: 85, shoot: 79, pass: 70, stam: 77 },
      { name: 'Bagas Prakoso', no: 10, pos: 'MID', pace: 75, shoot: 68, pass: 83, stam: 81 },
      { name: 'Candra Wijaya', no: 7, pos: 'FWD', pace: 80, shoot: 75, pass: 69, stam: 74 },
      { name: 'Dani Setiawan', no: 5, pos: 'DEF', pace: 70, shoot: 53, pass: 69, stam: 82 },
      { name: 'Eri Kusuma', no: 4, pos: 'DEF', pace: 72, shoot: 52, pass: 65, stam: 79 },
      { name: 'Fajar Ramadhan', no: 1, pos: 'GK', pace: 55, shoot: 40, pass: 61, stam: 75 },
      { name: 'Guntur Pratama', no: 11, pos: 'FWD', pace: 84, shoot: 71, pass: 67, stam: 73 },
      { name: 'Hadi Santoso', no: 6, pos: 'MID', pace: 73, shoot: 61, pass: 77, stam: 84 },
    ],
  },
  {
    id: 'ombak', name: 'Ombak Bali FC', short: 'OMB', city: 'Denpasar', colour: '#2471a3', trim: '#ffffff',
    motto: 'Ombak Tak Pernah Diam', fans: 31200,
    players: [
      { name: 'Made Wirawan', no: 9, pos: 'FWD', pace: 82, shoot: 80, pass: 73, stam: 78 },
      { name: 'Ketut Arya', no: 10, pos: 'MID', pace: 76, shoot: 67, pass: 85, stam: 80 },
      { name: 'Nyoman Dharma', no: 7, pos: 'FWD', pace: 84, shoot: 73, pass: 70, stam: 75 },
      { name: 'Gede Purnama', no: 4, pos: 'DEF', pace: 71, shoot: 54, pass: 68, stam: 83 },
      { name: 'Wayan Suta', no: 3, pos: 'DEF', pace: 70, shoot: 51, pass: 66, stam: 81 },
      { name: 'Komang Agus', no: 1, pos: 'GK', pace: 54, shoot: 39, pass: 60, stam: 76 },
      { name: 'Kadek Surya', no: 11, pos: 'MID', pace: 79, shoot: 63, pass: 80, stam: 82 },
      { name: 'Putu Eka', no: 2, pos: 'DEF', pace: 73, shoot: 50, pass: 65, stam: 80 },
    ],
  },
  {
    id: 'merapi', name: 'Merapi Rovers', short: 'MRP', city: 'Yogyakarta', colour: '#7b241c', trim: '#f9e79f',
    motto: 'Dari Lereng Merapi', fans: 27600,
    players: [
      { name: 'Sigit Wibowo', no: 9, pos: 'FWD', pace: 81, shoot: 79, pass: 72, stam: 78 },
      { name: 'Bambang Riyanto', no: 8, pos: 'MID', pace: 74, shoot: 65, pass: 82, stam: 83 },
      { name: 'Joko Prasetyo', no: 7, pos: 'FWD', pace: 83, shoot: 72, pass: 69, stam: 74 },
      { name: 'Sutrisno Hadi', no: 5, pos: 'DEF', pace: 71, shoot: 53, pass: 67, stam: 82 },
      { name: 'Warto Santoso', no: 4, pos: 'DEF', pace: 69, shoot: 50, pass: 64, stam: 81 },
      { name: 'Mulyono Adi', no: 1, pos: 'GK', pace: 55, shoot: 41, pass: 58, stam: 75 },
      { name: 'Paijo Slamet', no: 11, pos: 'FWD', pace: 82, shoot: 70, pass: 68, stam: 73 },
      { name: 'Rudi Hartono', no: 6, pos: 'MID', pace: 75, shoot: 62, pass: 76, stam: 84 },
    ],
  },
];

/** Free agents available on the transfer market between rounds. */
export const FREE_AGENTS = [
  { name: 'Doni Kurniawan', no: 14, pos: 'FWD', pace: 83, shoot: 78, pass: 70, stam: 76 },
  { name: 'Agus Setiawan', no: 15, pos: 'MID', pace: 77, shoot: 64, pass: 84, stam: 82 },
  { name: 'Budi Hartono', no: 16, pos: 'DEF', pace: 74, shoot: 52, pass: 70, stam: 85 },
  { name: 'Eko Saputro', no: 17, pos: 'GK', pace: 58, shoot: 40, pass: 64, stam: 78 },
];

export function clubById(id) {
  return CLUBS.find((c) => c.id === id) ?? CLUBS[0];
}

export function cloneSquad(club) {
  return club.players.map((p) => ({ ...p, fitness: 100, goals: 0, assists: 0, tackles: 0, cards: 0 }));
}
