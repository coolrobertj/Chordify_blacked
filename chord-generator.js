/**
 * chord-generator.js
 * Generates fretboard voicings for guitar (6-string) and baritone uke (4-string DGBE).
 * Used to auto-fill missing chords when importing songs.
 */

const B = '\u266D';   // ♭
const S = '\u266F';   // ♯

/* ── Note / interval helpers ── */

const NOTES = ['C',`C${S}`,'D',`D${S}`,'E','F',`F${S}`,'G',`G${S}`,'A',`A${S}`,'B'];
const NOTE_SEMI = {
  'C':0, [`C${S}`]:1, [`D${B}`]:1,
  'D':2, [`D${S}`]:3, [`E${B}`]:3,
  'E':4, [`F${B}`]:4,
  'F':5, [`E${S}`]:5, [`F${S}`]:6, [`G${B}`]:6,
  'G':7, [`G${S}`]:8, [`A${B}`]:8,
  'A':9, [`A${S}`]:10, [`B${B}`]:10,
  'B':11, [`C${B}`]:11
};

/** Normalise fancy Unicode chars that Chordify sometimes uses */
function normalizeChordName(name) {
  return name
    .replace(/\u2070/g, '0').replace(/\u00B9/g, '1').replace(/\u00B2/g, '2')
    .replace(/\u00B3/g, '3').replace(/\u2074/g, '4').replace(/\u2075/g, '5')
    .replace(/\u2076/g, '6').replace(/\u2077/g, '7').replace(/\u2078/g, '8')
    .replace(/\u2079/g, '9')
    .replace(/\u2098/g, 'm')  // subscript m
    .replace(/\u1D50\u1D43\u02B2/g, 'maj')  // modifier letters ᵐᵃʲ
    .replace(/([A-G])b/g, `$1${B}`)
    .replace(/#/g, S);
}

/* Parse "Bbm7", "F#sus4", "Am/G" etc. into { root, rootSemi, quality, bass, bassSemi } */
function parseChord(name) {
  name = normalizeChordName(name);

  let bass = null, bassSemi = null;
  const slashIdx = name.indexOf('/');
  if (slashIdx > 0) {
    const bassStr = name.slice(slashIdx + 1);
    const br = (bassStr.length >= 2 && `${B}${S}`.includes(bassStr[1])) ? bassStr.slice(0, 2) : bassStr[0];
    bassSemi = NOTE_SEMI[br];
    bass = br;
    name = name.slice(0, slashIdx);
  }
  let root, quality;
  if (name.length >= 2 && `${B}${S}`.includes(name[1])) {
    root = name.slice(0, 2);
    quality = name.slice(2);
  } else {
    root = name[0];
    quality = name.slice(1);
  }
  const rootSemi = NOTE_SEMI[root];
  return { root, rootSemi, quality, bass, bassSemi };
}

/* Map quality strings to semitone intervals (relative to root) */
const QUALITY_INTERVALS = {
  '':        [0, 4, 7],          // major
  'maj':     [0, 4, 7],
  'm':       [0, 3, 7],          // minor
  'min':     [0, 3, 7],
  '7':       [0, 4, 7, 10],      // dominant 7
  'maj7':    [0, 4, 7, 11],      // major 7
  'M7':      [0, 4, 7, 11],
  'm7':      [0, 3, 7, 10],      // minor 7
  'min7':    [0, 3, 7, 10],
  'dim':     [0, 3, 6],          // diminished
  'dim7':    [0, 3, 6, 9],
  'aug':     [0, 4, 8],          // augmented
  'sus4':    [0, 5, 7],
  'sus2':    [0, 2, 7],
  'add9':    [0, 4, 7, 14],
  '9':       [0, 4, 7, 10, 14],
  'm9':      [0, 3, 7, 10, 14],
  'maj9':    [0, 4, 7, 11, 14],
  '6':       [0, 4, 7, 9],
  'm6':      [0, 3, 7, 9],
  '11':      [0, 4, 7, 10, 14, 17],
  'm11':     [0, 3, 7, 10, 14, 17],
  '13':      [0, 4, 7, 10, 14, 21],
  '5':       [0, 7],             // power chord
  'aug7':    [0, 4, 8, 10],
  'mmaj7':   [0, 3, 7, 11],      // minor-major 7
  '7sus4':   [0, 5, 7, 10],
  '7sus2':   [0, 2, 7, 10],
  'add11':   [0, 4, 7, 17],
};

/* ── Instrument tunings (open string MIDI notes) ── */
const TUNINGS = {
  guitar:   [40, 45, 50, 55, 59, 64],  // E A D G B E
  bariuke:  [50, 55, 59, 64],           // D G B E
};

/**
 * Generate a voicing for the given chord on the given instrument.
 * Returns an array of fret numbers (-1 = mute, 0 = open, 1+ = fret)
 * or null if the chord can't be parsed.
 */
function generateVoicing(chordName, instrument) {
  const parsed = parseChord(chordName);
  if (parsed.rootSemi === undefined) return null;

  const intervals = QUALITY_INTERVALS[parsed.quality];
  if (!intervals) return null;

  const tuning = TUNINGS[instrument];
  if (!tuning) return null;
  const numStrings = tuning.length;

  // Build the set of target pitch classes
  const targetPCs = new Set(intervals.map(i => (parsed.rootSemi + i) % 12));

  // For slash chords, ensure the bass note is included
  if (parsed.bassSemi !== null) targetPCs.add(parsed.bassSemi % 12);

  // Try to find a compact voicing using a brute-force search over fret windows
  let bestVoicing = null;
  let bestScore = -Infinity;

  // Try barre/open positions from fret 0 up to fret 9
  for (let baseFret = 0; baseFret <= 9; baseFret++) {
    const maxFret = baseFret + 3; // 4-fret span
    const voicing = new Array(numStrings).fill(-1);
    let matchCount = 0;
    const usedPCs = new Set();

    for (let s = 0; s < numStrings; s++) {
      const openNote = tuning[s];
      let bestFret = -1;
      let bestFretDist = Infinity;

      // Try each fret in the window (and also open = fret 0)
      const fretsToTry = [0];
      for (let f = Math.max(1, baseFret); f <= maxFret; f++) fretsToTry.push(f);

      for (const f of fretsToTry) {
        const notePC = (openNote + f) % 12;
        if (targetPCs.has(notePC)) {
          // Open strings cost more when baseFret > 0 (barre position)
          const dist = f === 0 ? (baseFret > 0 ? baseFret + 1 : 0) : Math.abs(f - baseFret);
          if (dist < bestFretDist) {
            bestFret = f;
            bestFretDist = dist;
          }
        }
      }

      if (bestFret >= 0) {
        voicing[s] = bestFret;
        matchCount++;
        usedPCs.add((openNote + bestFret) % 12);
      }
    }

    // Score this voicing
    const coversAll = [...targetPCs].every(pc => usedPCs.has(pc));
    const playedStrings = voicing.filter(f => f >= 0).length;
    const nonZero = voicing.filter(f => f > 0);
    const spread = nonZero.length ? Math.max(...nonZero) - Math.min(...nonZero) : 0;
    const hasOpen = voicing.some(f => f === 0);
    const maxFretUsed = nonZero.length ? Math.max(...nonZero) : 0;

    // Penalize mixing open strings with high frets (physically unplayable)
    const mixPenalty = (hasOpen && maxFretUsed > 4) ? 200 : 0;

    // Penalize if bass note isn't correct for slash chords
    let bassCorrect = true;
    if (parsed.bassSemi !== null) {
      for (let s = 0; s < numStrings; s++) {
        if (voicing[s] >= 0) {
          const pc = (tuning[s] + voicing[s]) % 12;
          bassCorrect = (pc === parsed.bassSemi % 12);
          break;
        }
      }
    }

    // Prefer root on lowest sounding string
    let hasRoot = false;
    for (let s = 0; s < numStrings; s++) {
      if (voicing[s] >= 0) {
        const pc = (tuning[s] + voicing[s]) % 12;
        hasRoot = (pc === parsed.rootSemi);
        break;
      }
    }

    const score =
      (coversAll ? 100 : 0) +
      (bassCorrect ? 30 : 0) +
      (hasRoot ? 20 : 0) +
      playedStrings * 10 -
      spread * 5 -
      baseFret * 5 -
      mixPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestVoicing = [...voicing];
    }
  }

  // For guitar, mute unused low strings for cleaner voicing
  if (instrument === 'guitar' && bestVoicing) {
    let foundPlayed = false;
    for (let s = 0; s < numStrings; s++) {
      if (bestVoicing[s] >= 0) { foundPlayed = true; break; }
      if (!foundPlayed) bestVoicing[s] = -1;
    }
  }

  return bestVoicing;
}

/**
 * Given a list of chord names, check the DB for missing chords and generate voicings.
 * @param {string[]} chordNames - array of chord name strings
 * @param {function} getAllChords - function(instrument) that returns { name: [[frets], ...] }
 * @param {function} upsertChord - function(instrument, name, frets, voicingIndex)
 * @returns {number} count of new voicings added
 */
function ensureChordsExist(chordNames, getAllChordsFn, upsertChordFn) {
  const instruments = ['guitar', 'bariuke'];
  let added = 0;

  // Deduplicate and normalise chord names
  const uniqueNames = [...new Set(chordNames.map(normalizeChordName))];

  for (const inst of instruments) {
    const existing = getAllChordsFn(inst);
    for (const name of uniqueNames) {
      if (name === '\uD834\uDD3D' || name === 'N' || !name) continue;
      if (existing[name] && existing[name].length > 0) continue;

      const voicing = generateVoicing(name, inst);
      if (voicing) {
        upsertChordFn(inst, name, voicing, 0);
        added++;
        console.log(`  Generated ${inst} voicing for: ${name} → [${voicing}]`);
      } else {
        console.log(`  Could not generate ${inst} voicing for: ${name}`);
      }
    }
  }

  return added;
}

module.exports = { generateVoicing, ensureChordsExist, parseChord, normalizeChordName };
