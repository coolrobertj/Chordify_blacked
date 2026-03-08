const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, 'chords.db');
let db;

function getDB() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    // Migrate: if old schema without voicing_index, drop and recreate
    const table = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='chord_diagrams'").get();
    if (table) {
      const cols = db.prepare('PRAGMA table_info(chord_diagrams)').all();
      if (!cols.some(c => c.name === 'voicing_index')) {
        db.exec('DROP TABLE chord_diagrams');
      }
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS chord_diagrams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        instrument TEXT NOT NULL,
        chord_name TEXT NOT NULL,
        voicing_index INTEGER NOT NULL DEFAULT 0,
        frets TEXT NOT NULL,
        UNIQUE(instrument, chord_name, voicing_index)
      )
    `);
    seedIfEmpty();
  }
  return db;
}

function seedIfEmpty() {
  const count = db.prepare('SELECT COUNT(*) as c FROM chord_diagrams').get().c;
  if (count > 0) return;
  const insert = db.prepare(
    'INSERT OR IGNORE INTO chord_diagrams (instrument, chord_name, voicing_index, frets) VALUES (?, ?, ?, ?)'
  );
  const tx = db.transaction((rows) => {
    for (const row of rows) insert.run(row[0], row[1], row[3] || 0, JSON.stringify(row[2]));
  });
  tx(SEED_DATA);
  console.log(`Seeded ${SEED_DATA.length} chord voicings into database.`);
}

/* ── Query helpers ── */

function getAllChords(instrument) {
  const rows = getDB()
    .prepare('SELECT chord_name, voicing_index, frets FROM chord_diagrams WHERE instrument = ? ORDER BY chord_name, voicing_index')
    .all(instrument);
  const result = {};
  for (const row of rows) {
    if (!result[row.chord_name]) result[row.chord_name] = [];
    result[row.chord_name].push(JSON.parse(row.frets));
  }
  return result;
}

function upsertChord(instrument, chordName, frets, voicingIndex = 0) {
  getDB().prepare(
    `INSERT INTO chord_diagrams (instrument, chord_name, voicing_index, frets)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(instrument, chord_name, voicing_index) DO UPDATE SET frets = excluded.frets`
  ).run(instrument, chordName, voicingIndex, JSON.stringify(frets));
}

function close() {
  if (db) { db.close(); db = null; }
}

/* ── Seed data ──
   Guitar:        [lowE, A, D, G, B, hiE]  -1 = mute, 0 = open
   Baritone Uke:  [D, G, B, E]             DGBE tuning              */

const B = '\u266D';   // ♭
const S = '\u266F';   // ♯

const SEED_DATA = [
  // ═══════════════════════ GUITAR — MAJOR ═══════════════════════
  ['guitar', 'C',           [-1,3,2,0,1,0]],
  ['guitar', `C${S}`,       [-1,4,6,6,6,4]],
  ['guitar', `D${B}`,       [-1,4,6,6,6,4]],
  ['guitar', 'D',           [-1,-1,0,2,3,2]],
  ['guitar', `D${S}`,       [-1,-1,1,3,4,3]],
  ['guitar', `E${B}`,       [-1,-1,1,3,4,3]],
  ['guitar', 'E',           [0,2,2,1,0,0]],
  ['guitar', 'F',           [1,3,3,2,1,1]],
  ['guitar', `F${S}`,       [2,4,4,3,2,2]],
  ['guitar', `G${B}`,       [2,4,4,3,2,2]],
  ['guitar', 'G',           [3,2,0,0,0,3]],
  ['guitar', `G${S}`,       [4,6,6,5,4,4]],
  ['guitar', `A${B}`,       [4,6,6,5,4,4]],
  ['guitar', 'A',           [-1,0,2,2,2,0]],
  ['guitar', `A${S}`,       [-1,1,3,3,3,1]],
  ['guitar', `B${B}`,       [-1,1,3,3,3,1]],
  ['guitar', 'B',           [-1,2,4,4,4,2]],

  // ═══════════════════════ GUITAR — MINOR ═══════════════════════
  ['guitar', 'Cm',          [-1,3,5,5,4,3]],
  ['guitar', `C${S}m`,      [-1,4,6,6,5,4]],
  ['guitar', `D${B}m`,      [-1,4,6,6,5,4]],
  ['guitar', 'Dm',          [-1,-1,0,2,3,1]],
  ['guitar', `D${S}m`,      [-1,-1,1,3,4,2]],
  ['guitar', `E${B}m`,      [-1,-1,1,3,4,2]],
  ['guitar', 'Em',          [0,2,2,0,0,0]],
  ['guitar', 'Fm',          [1,3,3,1,1,1]],
  ['guitar', `F${S}m`,      [2,4,4,2,2,2]],
  ['guitar', `G${B}m`,      [2,4,4,2,2,2]],
  ['guitar', 'Gm',          [3,5,5,3,3,3]],
  ['guitar', `G${S}m`,      [4,6,6,4,4,4]],
  ['guitar', `A${B}m`,      [4,6,6,4,4,4]],
  ['guitar', 'Am',          [-1,0,2,2,1,0]],
  ['guitar', `A${S}m`,      [-1,1,3,3,2,1]],
  ['guitar', `B${B}m`,      [-1,1,3,3,2,1]],
  ['guitar', 'Bm',          [-1,2,4,4,3,2]],

  // ═══════════════════════ GUITAR — DOMINANT 7 ═══════════════════
  ['guitar', 'C7',          [-1,3,2,3,1,0]],
  ['guitar', `C${S}7`,      [-1,4,6,4,6,4]],
  ['guitar', `D${B}7`,      [-1,4,6,4,6,4]],
  ['guitar', 'D7',          [-1,-1,0,2,1,2]],
  ['guitar', `D${S}7`,      [-1,-1,1,3,2,3]],
  ['guitar', `E${B}7`,      [-1,-1,1,3,2,3]],
  ['guitar', 'E7',          [0,2,0,1,0,0]],
  ['guitar', 'F7',          [1,3,1,2,1,1]],
  ['guitar', `F${S}7`,      [2,4,2,3,2,2]],
  ['guitar', `G${B}7`,      [2,4,2,3,2,2]],
  ['guitar', 'G7',          [3,2,0,0,0,1]],
  ['guitar', `G${S}7`,      [4,6,4,5,4,4]],
  ['guitar', `A${B}7`,      [4,6,4,5,4,4]],
  ['guitar', 'A7',          [-1,0,2,0,2,0]],
  ['guitar', `A${S}7`,      [-1,1,3,1,3,1]],
  ['guitar', `B${B}7`,      [-1,1,3,1,3,1]],
  ['guitar', 'B7',          [-1,2,1,2,0,2]],

  // ═══════════════════════ GUITAR — MAJOR 7 ═══════════════════════
  ['guitar', 'Cmaj7',       [-1,3,2,0,0,0]],
  ['guitar', `C${S}maj7`,   [-1,4,3,1,1,1]],
  ['guitar', `D${B}maj7`,   [-1,4,3,1,1,1]],
  ['guitar', 'Dmaj7',       [-1,-1,0,2,2,2]],
  ['guitar', `D${S}maj7`,   [-1,-1,1,3,3,3]],
  ['guitar', `E${B}maj7`,   [-1,-1,1,3,3,3]],
  ['guitar', 'Emaj7',       [0,2,1,1,0,0]],
  ['guitar', 'Fmaj7',       [-1,-1,3,2,1,0]],
  ['guitar', `F${S}maj7`,   [-1,-1,4,3,2,1]],
  ['guitar', `G${B}maj7`,   [-1,-1,4,3,2,1]],
  ['guitar', 'Gmaj7',       [3,2,0,0,0,2]],
  ['guitar', `G${S}maj7`,   [4,6,5,5,4,4]],
  ['guitar', `A${B}maj7`,   [4,6,5,5,4,4]],
  ['guitar', 'Amaj7',       [-1,0,2,1,2,0]],
  ['guitar', `A${S}maj7`,   [-1,1,3,2,3,1]],
  ['guitar', `B${B}maj7`,   [-1,1,3,2,3,1]],
  ['guitar', 'Bmaj7',       [-1,2,4,3,4,2]],

  // ═══════════════════════ GUITAR — MINOR 7 ═══════════════════════
  ['guitar', 'Cm7',         [-1,3,5,3,4,3]],
  ['guitar', `C${S}m7`,     [-1,4,6,4,5,4]],
  ['guitar', `D${B}m7`,     [-1,4,6,4,5,4]],
  ['guitar', 'Dm7',         [-1,-1,0,2,1,1]],
  ['guitar', `D${S}m7`,     [-1,-1,1,3,2,2]],
  ['guitar', `E${B}m7`,     [-1,-1,1,3,2,2]],
  ['guitar', 'Em7',         [0,2,0,0,0,0]],
  ['guitar', 'Fm7',         [1,3,1,1,1,1]],
  ['guitar', `F${S}m7`,     [2,4,2,2,2,2]],
  ['guitar', `G${B}m7`,     [2,4,2,2,2,2]],
  ['guitar', 'Gm7',         [3,5,3,3,3,3]],
  ['guitar', `G${S}m7`,     [4,6,4,4,4,4]],
  ['guitar', `A${B}m7`,     [4,6,4,4,4,4]],
  ['guitar', 'Am7',         [-1,0,2,0,1,0]],
  ['guitar', `A${S}m7`,     [-1,1,3,1,2,1]],
  ['guitar', `B${B}m7`,     [-1,1,3,1,2,1]],
  ['guitar', 'Bm7',         [-1,2,4,2,3,2]],

  // ═══════════════════════ GUITAR — SUS4 ═══════════════════════
  ['guitar', 'Csus4',       [-1,3,3,0,1,1]],
  ['guitar', 'Dsus4',       [-1,-1,0,2,3,3]],
  ['guitar', 'Esus4',       [0,2,2,2,0,0]],
  ['guitar', 'Fsus4',       [1,3,3,3,1,1]],
  ['guitar', 'Gsus4',       [3,5,5,5,3,3]],
  ['guitar', 'Asus4',       [-1,0,2,2,3,0]],
  ['guitar', 'Bsus4',       [-1,2,4,4,5,2]],

  // ═══════════════════════ GUITAR — SUS2 ═══════════════════════
  ['guitar', 'Dsus2',       [-1,-1,0,2,3,0]],
  ['guitar', 'Esus2',       [0,2,4,4,0,0]],
  ['guitar', 'Asus2',       [-1,0,2,2,0,0]],
  ['guitar', 'Bsus2',       [-1,2,4,4,2,2]],

  // ═══════════════════════ GUITAR — DIMINISHED ═══════════════════
  ['guitar', 'Cdim',        [-1,3,4,2,1,-1]],
  ['guitar', `D${B}dim`,    [-1,-1,2,0,2,0]],
  ['guitar', 'Ddim',        [-1,-1,0,1,3,1]],
  ['guitar', `E${B}dim`,    [-1,-1,1,2,1,2]],
  ['guitar', 'Edim',        [0,1,2,0,-1,-1]],
  ['guitar', 'Fdim',        [-1,-1,3,1,0,1]],
  ['guitar', `F${S}dim`,    [-1,-1,4,2,1,2]],
  ['guitar', `G${B}dim`,    [-1,-1,4,2,1,2]],
  ['guitar', 'Gdim',        [-1,-1,5,3,2,3]],
  ['guitar', `A${B}dim`,    [-1,-1,6,4,3,4]],
  ['guitar', 'Adim',        [-1,0,1,2,1,-1]],
  ['guitar', `B${B}dim`,    [-1,1,2,3,2,-1]],
  ['guitar', 'Bdim',        [-1,2,3,4,3,-1]],

  // ═══════════════════════ GUITAR — AUGMENTED ═══════════════════
  ['guitar', 'Caug',        [-1,3,2,1,1,0]],
  ['guitar', 'Daug',        [-1,-1,0,3,3,2]],
  ['guitar', 'Eaug',        [0,3,2,1,1,0]],
  ['guitar', 'Faug',        [-1,-1,3,2,2,1]],
  ['guitar', 'Gaug',        [3,2,1,0,0,3]],
  ['guitar', 'Aaug',        [-1,0,3,2,2,1]],
  ['guitar', 'Baug',        [-1,2,1,0,0,3]],

  // ═══════════════════════ GUITAR — ADD / MISC ═══════════════════
  ['guitar', 'Cadd9',       [-1,3,2,0,3,0]],
  ['guitar', 'Dadd9',       [-1,-1,0,2,3,0]],
  ['guitar', 'Eadd9',       [0,2,2,1,0,2]],
  ['guitar', 'Fadd9',       [-1,-1,3,2,1,3]],
  ['guitar', 'Gadd9',       [3,2,0,2,0,3]],
  ['guitar', 'Aadd9',       [-1,0,2,4,2,0]],

  // ═══════════════════════ GUITAR — SLASH CHORDS ═══════════════════
  ['guitar', 'F/C',         [-1,3,3,2,1,1]],
  ['guitar', `B${B}/D`,     [-1,-1,0,3,3,1]],
  ['guitar', 'G/B',         [-1,2,0,0,0,3]],
  ['guitar', 'C/G',         [3,3,2,0,1,0]],
  ['guitar', 'D/F#',        [2,-1,0,2,3,2]],
  ['guitar', `D/F${S}`,     [2,-1,0,2,3,2]],
  ['guitar', 'Am/C',        [-1,3,2,2,1,0]],
  ['guitar', 'Am/E',        [0,0,2,2,1,0]],
  ['guitar', 'Am/G',        [3,0,2,2,1,0]],
  ['guitar', 'Em/B',        [-1,2,2,0,0,0]],
  ['guitar', 'Em/D',        [-1,-1,0,0,0,0]],
  ['guitar', 'C/E',         [0,3,2,0,1,0]],
  ['guitar', 'G/D',         [-1,-1,0,0,0,3]],
  ['guitar', 'Dm/C',        [-1,3,0,2,3,1]],
  ['guitar', 'Dm/F',        [1,-1,0,2,3,1]],

  // ═══════════════════════ GUITAR — 9 / 6 / OTHER ═══════════════════
  ['guitar', 'C9',          [-1,3,2,3,3,0]],
  ['guitar', 'D9',          [-1,-1,0,2,1,0]],
  ['guitar', 'E9',          [0,2,0,1,0,2]],
  ['guitar', 'G9',          [3,2,0,2,0,1]],
  ['guitar', 'A9',          [-1,0,2,4,2,3]],
  ['guitar', 'Am9',         [-1,0,2,4,1,0]],
  ['guitar', 'Dm9',         [-1,-1,0,2,1,0]],

  // ═══════════════════════ BARITONE UKE — MAJOR ═══════════════════
  ['bariuke', 'C',          [2,0,1,0]],
  ['bariuke', `C${S}`,      [3,1,2,4]],
  ['bariuke', `D${B}`,      [3,1,2,4]],
  ['bariuke', 'D',          [0,2,3,2]],
  ['bariuke', `D${S}`,      [1,3,4,3]],
  ['bariuke', `E${B}`,      [1,3,4,3]],
  ['bariuke', 'E',          [2,1,0,0]],
  ['bariuke', 'F',          [3,2,1,1]],
  ['bariuke', `F${S}`,      [4,3,2,2]],
  ['bariuke', `G${B}`,      [4,3,2,2]],
  ['bariuke', 'G',          [0,0,0,3]],
  ['bariuke', `G${S}`,      [1,1,1,4]],
  ['bariuke', `A${B}`,      [1,1,1,4]],
  ['bariuke', 'A',          [2,2,2,0]],
  ['bariuke', `A${S}`,      [3,3,3,1]],
  ['bariuke', `B${B}`,      [3,3,3,1]],
  ['bariuke', 'B',          [4,4,4,2]],

  // ═══════════════════════ BARITONE UKE — MINOR ═══════════════════
  ['bariuke', 'Cm',         [1,0,1,3]],
  ['bariuke', `C${S}m`,     [2,1,2,0]],
  ['bariuke', `D${B}m`,     [2,1,2,0]],
  ['bariuke', 'Dm',         [0,2,3,1]],
  ['bariuke', `D${S}m`,     [1,3,4,2]],
  ['bariuke', `E${B}m`,     [1,3,4,2]],
  ['bariuke', 'Em',         [2,0,0,0]],
  ['bariuke', 'Fm',         [3,1,1,1]],
  ['bariuke', `F${S}m`,     [4,2,2,2]],
  ['bariuke', `G${B}m`,     [4,2,2,2]],
  ['bariuke', 'Gm',         [0,3,3,3]],
  ['bariuke', `G${S}m`,     [1,4,4,4]],
  ['bariuke', `A${B}m`,     [1,4,4,4]],
  ['bariuke', 'Am',         [2,2,1,0]],
  ['bariuke', `A${S}m`,     [3,3,2,1]],
  ['bariuke', `B${B}m`,     [3,3,2,1]],
  ['bariuke', 'Bm',         [4,4,3,2]],

  // ═══════════════════════ BARITONE UKE — DOMINANT 7 ═══════════════
  ['bariuke', 'C7',         [2,3,1,0]],
  ['bariuke', `C${S}7`,     [3,4,2,1]],
  ['bariuke', `D${B}7`,     [3,4,2,1]],
  ['bariuke', 'D7',         [0,2,1,2]],
  ['bariuke', `D${S}7`,     [1,3,2,3]],
  ['bariuke', `E${B}7`,     [1,3,2,3]],
  ['bariuke', 'E7',         [0,1,0,0]],
  ['bariuke', 'F7',         [1,2,1,1]],
  ['bariuke', `F${S}7`,     [2,3,2,2]],
  ['bariuke', `G${B}7`,     [2,3,2,2]],
  ['bariuke', 'G7',         [0,0,0,1]],
  ['bariuke', `G${S}7`,     [1,1,1,2]],
  ['bariuke', `A${B}7`,     [1,1,1,2]],
  ['bariuke', 'A7',         [2,0,2,0]],
  ['bariuke', `A${S}7`,     [3,1,3,1]],
  ['bariuke', `B${B}7`,     [3,1,3,1]],
  ['bariuke', 'B7',         [1,2,0,2]],

  // ═══════════════════════ BARITONE UKE — MAJOR 7 ═══════════════════
  ['bariuke', 'Cmaj7',      [2,0,0,0]],
  ['bariuke', `C${S}maj7`,  [3,1,1,1]],
  ['bariuke', `D${B}maj7`,  [3,1,1,1]],
  ['bariuke', 'Dmaj7',      [0,2,2,2]],
  ['bariuke', `D${S}maj7`,  [1,3,3,3]],
  ['bariuke', `E${B}maj7`,  [1,3,3,3]],
  ['bariuke', 'Emaj7',      [1,1,0,0]],
  ['bariuke', 'Fmaj7',      [3,2,1,0]],
  ['bariuke', `F${S}maj7`,  [4,3,2,1]],
  ['bariuke', `G${B}maj7`,  [4,3,2,1]],
  ['bariuke', 'Gmaj7',      [0,0,0,2]],
  ['bariuke', `G${S}maj7`,  [1,1,1,3]],
  ['bariuke', `A${B}maj7`,  [1,1,1,3]],
  ['bariuke', 'Amaj7',      [2,1,2,0]],
  ['bariuke', `A${S}maj7`,  [3,2,3,1]],
  ['bariuke', `B${B}maj7`,  [3,2,3,1]],
  ['bariuke', 'Bmaj7',      [4,3,4,2]],

  // ═══════════════════════ BARITONE UKE — MINOR 7 ═══════════════════
  ['bariuke', 'Cm7',        [1,3,1,3]],
  ['bariuke', `C${S}m7`,    [2,4,2,4]],
  ['bariuke', `D${B}m7`,    [2,4,2,4]],
  ['bariuke', 'Dm7',        [0,2,1,1]],
  ['bariuke', `D${S}m7`,    [1,3,2,2]],
  ['bariuke', `E${B}m7`,    [1,3,2,2]],
  ['bariuke', 'Em7',        [0,0,0,0]],
  ['bariuke', 'Fm7',        [1,1,1,1]],
  ['bariuke', `F${S}m7`,    [2,2,2,2]],
  ['bariuke', `G${B}m7`,    [2,2,2,2]],
  ['bariuke', 'Gm7',        [3,3,3,3]],
  ['bariuke', `G${S}m7`,    [4,4,4,4]],
  ['bariuke', `A${B}m7`,    [4,4,4,4]],
  ['bariuke', 'Am7',        [2,0,1,0]],
  ['bariuke', `A${S}m7`,    [3,1,2,1]],
  ['bariuke', `B${B}m7`,    [3,1,2,1]],
  ['bariuke', 'Bm7',        [0,2,0,2]],

  // ═══════════════════════ BARITONE UKE — SUS4 ═══════════════════
  ['bariuke', 'Csus4',      [3,0,1,1]],
  ['bariuke', 'Dsus4',      [0,2,3,3]],
  ['bariuke', 'Esus4',      [2,2,0,0]],
  ['bariuke', 'Fsus4',      [3,3,1,1]],
  ['bariuke', 'Gsus4',      [0,0,1,3]],
  ['bariuke', 'Asus4',      [2,2,3,0]],
  ['bariuke', 'Bsus4',      [4,4,5,2]],

  // ═══════════════════════ BARITONE UKE — SUS2 ═══════════════════
  ['bariuke', 'Dsus2',      [0,2,3,0]],
  ['bariuke', 'Esus2',      [4,4,0,0]],
  ['bariuke', 'Asus2',      [2,2,0,0]],
  ['bariuke', 'Gsus2',      [0,0,3,3]],

  // ═══════════════════════ BARITONE UKE — DIMINISHED ═══════════════
  ['bariuke', `D${B}dim`,   [2,0,2,0]],
  ['bariuke', 'Ddim',       [0,1,3,1]],
  ['bariuke', 'Edim',       [2,0,2,0]],
  ['bariuke', 'Fdim',       [3,1,0,1]],
  ['bariuke', 'Gdim',       [0,1,0,1]],
  ['bariuke', 'Adim',       [1,2,1,2]],
  ['bariuke', 'Bdim',       [3,4,3,1]],
  ['bariuke', 'Cdim',       [1,2,1,2]],
  ['bariuke', `E${B}dim`,   [1,2,1,2]],
  ['bariuke', `F${S}dim`,   [1,2,1,2]],
  ['bariuke', `A${B}dim`,   [0,1,0,1]],
  ['bariuke', `B${B}dim`,   [2,0,2,0]],

  // ═══════════════════════ BARITONE UKE — AUGMENTED ═══════════════
  ['bariuke', 'Caug',       [2,1,1,0]],
  ['bariuke', 'Daug',       [0,3,3,2]],
  ['bariuke', 'Eaug',       [2,1,1,0]],
  ['bariuke', 'Faug',       [3,2,2,1]],
  ['bariuke', 'Gaug',       [0,0,0,3]],
  ['bariuke', 'Aaug',       [3,2,2,1]],
  ['bariuke', 'Baug',       [0,0,0,3]],

  // ═══════════════════════ BARITONE UKE — ADD / MISC ═══════════════
  ['bariuke', 'Cadd9',      [2,0,3,0]],
  ['bariuke', 'Dadd9',      [0,2,3,0]],
  ['bariuke', 'Gadd9',      [0,2,0,3]],
  ['bariuke', 'Aadd9',      [4,2,0,0]],

  // ═══════════════════════ BARITONE UKE — SLASH CHORDS ═══════════
  ['bariuke', 'F/C',        [3,2,1,1]],
  ['bariuke', `B${B}/D`,    [0,3,3,1]],
  ['bariuke', 'G/B',        [0,0,0,3]],
  ['bariuke', 'C/G',        [2,0,1,0]],
  ['bariuke', 'Am/C',       [2,2,1,0]],
  ['bariuke', 'Am/E',       [2,2,1,0]],
  ['bariuke', 'Am/G',       [2,2,1,0]],
  ['bariuke', 'Em/D',       [0,0,0,0]],
  ['bariuke', 'C/E',        [2,0,1,0]],
  ['bariuke', 'Dm/C',       [0,2,3,1]],
  ['bariuke', 'Dm/F',       [0,2,3,1]],

  // ═══════════════════════ GUITAR — ALT VOICINGS (index 1) ═══════════
  ['guitar', 'C',    [8,10,10,9,8,8], 1],
  ['guitar', 'D',    [-1,5,7,7,7,5], 1],
  ['guitar', 'E',    [-1,7,9,9,9,7], 1],
  ['guitar', 'F',    [-1,-1,3,2,1,1], 1],
  ['guitar', 'G',    [3,5,5,4,3,3], 1],
  ['guitar', 'A',    [5,7,7,6,5,5], 1],
  ['guitar', 'B',    [7,9,9,8,7,7], 1],
  ['guitar', `B${B}`,  [6,8,8,7,6,6], 1],
  ['guitar', `E${B}`,  [-1,6,8,8,8,6], 1],
  ['guitar', `A${B}`,  [-1,-1,6,5,4,4], 1],
  ['guitar', 'Am',   [5,7,7,5,5,5], 1],
  ['guitar', 'Dm',   [-1,5,7,7,6,5], 1],
  ['guitar', 'Em',   [-1,7,9,9,8,7], 1],
  ['guitar', 'Bm',   [7,9,9,7,7,7], 1],
  ['guitar', 'A7',   [5,7,5,6,5,5], 1],
  ['guitar', 'D7',   [-1,5,7,5,7,5], 1],
  ['guitar', 'E7',   [-1,7,9,7,9,7], 1],
  ['guitar', 'Am7',  [5,7,5,5,5,5], 1],
  ['guitar', 'Dm7',  [-1,5,7,5,6,5], 1],

  // ═══════════════════════ BARITONE UKE — ALT VOICINGS (index 1) ═══════
  ['bariuke', 'C',   [5,5,5,3], 1],
  ['bariuke', 'D',   [7,7,7,5], 1],
  ['bariuke', 'G',   [5,4,3,3], 1],
  ['bariuke', 'A',   [7,6,5,5], 1],
  ['bariuke', `B${B}`, [6,5,6,6], 1],
  ['bariuke', 'Am',  [5,5,5,5], 1],
  ['bariuke', 'Em',  [5,4,3,3], 1],
];

module.exports = { getDB, getAllChords, upsertChord, close };
