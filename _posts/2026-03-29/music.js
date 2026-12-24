// Music logic for Horn Hero, without any DOM: challenges, interval spelling and rhythm notation.
// Notes are MIDI numbers as displayed, in the chosen transposition.
import { noteEntry } from './pitch.js';

// Ranges in treble clef; interval targets must stay inside them too.
export const LEVELS = {
  easy:   { low: 60, high: 79, naturalsOnly: true,  intervals: [4, 5, 7, 12],          directions: [1] },
  medium: { low: 53, high: 81, naturalsOnly: false, intervals: [3, 4, 5, 7, 9, 12],    directions: [1, -1] },
  hard:   { low: 48, high: 86, naturalsOnly: false, intervals: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], directions: [1, -1] },
};
const INTERVAL_NAMES = {
  1: 'minor 2nd', 2: 'major 2nd', 3: 'minor 3rd', 4: 'major 3rd', 5: 'perfect 4th', 6: 'tritone',
  7: 'perfect 5th', 8: 'minor 6th', 9: 'major 6th', 10: 'minor 7th', 11: 'major 7th', 12: 'octave',
};
const NATURAL_PITCH_CLASSES = new Set([0, 2, 4, 5, 7, 9, 11]);
const LETTERS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
const LETTER_PITCH_CLASSES = [0, 2, 4, 5, 7, 9, 11];
// Letter names spanned by each interval, so a major 3rd above E is G# rather than Ab
const INTERVAL_LETTER_STEPS = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 4, 8: 5, 9: 5, 10: 6, 11: 6, 12: 7 };
const ACCIDENTALS = { '-2': 'bb', '-1': 'b', 0: null, 1: '#', 2: '##' };

export const BEATS_PER_MEASURE = 4;  // 4/4
const SLOTS_PER_MEASURE = 2 * BEATS_PER_MEASURE;  // eighth notes per measure
// Note values in eighths, longest first; rests use the undotted ones
const NOTE_VALUES = [
  { slots: 8, code: 'w', dotted: false },
  { slots: 6, code: 'h', dotted: true },
  { slots: 4, code: 'h', dotted: false },
  { slots: 3, code: 'q', dotted: true },
  { slots: 2, code: 'q', dotted: false },
  { slots: 1, code: '8', dotted: false },
];
const REST_VALUES = NOTE_VALUES.filter(v => !v.dotted);

export function isNatural(midi) {
  return NATURAL_PITCH_CLASSES.has(((midi % 12) + 12) % 12);
}

// ── Challenges ─────────────────────────────────────────────────────────────
/**
 * A random round for the mode ('notes' or 'intervals') at the level, never the same as the previous round:
 * { start, startEntry, target, targetEntry }, plus { semis, direction } for intervals.
 * In notes mode there is no start note (start and startEntry are null).
 */
export function pickRound({ mode, level, previous, random = Math.random }) {
  const pick = items => items[Math.floor(random() * items.length)];
  const notes = [];
  for (let m = level.low; m <= level.high; m++) {
    if (!level.naturalsOnly || isNatural(m)) notes.push(m);
  }
  for (;;) {
    if (mode === 'notes') {
      const target = pick(notes);
      if (!previous || previous.target !== target) {
        return { start: null, startEntry: null, target, targetEntry: noteEntry(target) };
      }
      continue;
    }
    const start = pick(notes);
    const semis = pick(level.intervals);
    const direction = pick(level.directions);
    const target = start + direction * semis;
    const repeat = previous && previous.start === start && previous.target === target;
    if (target >= level.low && target <= level.high && !repeat) {
      const startEntry = noteEntry(start);
      return { start, target, semis, direction, startEntry, targetEntry: spellTarget(startEntry, target, direction * semis) };
    }
  }
}

/** Note entry for the target, spelled by counting letter names from the start note. */
export function spellTarget(startEntry, target, semis) {
  const [startName, startOctave] = startEntry.key.split('/');
  const steps = Math.sign(semis) * INTERVAL_LETTER_STEPS[Math.abs(semis)];
  const index = LETTERS.indexOf(startName[0]) + 7 * Number(startOctave) + steps;
  const letter = ((index % 7) + 7) % 7;
  const octave = Math.floor(index / 7);
  const acc = ACCIDENTALS[target - (LETTER_PITCH_CLASSES[letter] + 12 * (octave + 1))];
  const name = LETTERS[letter] + (acc || '');
  return { key: `${name}/${octave}`, acc, midi: target, label: name.charAt(0).toUpperCase() + name.slice(1) + octave };
}

/** "up a major 3rd ↑", "down an octave ↓"... */
export function describeInterval({ semis, direction }) {
  const name = INTERVAL_NAMES[semis];
  const article = /^[aeiou]/.test(name) ? ' an ' : ' a ';
  return (direction > 0 ? 'up' : 'down') + article + name + (direction > 0 ? ' ↑' : ' ↓');
}

// ── Rhythm notation ────────────────────────────────────────────────────────
/**
 * Played notes ({ midi, start, end, gridStart, slot }, end null while sounding, slot counting eighths
 * from gridStart) as notation: notes and the rests between them, in eighth-note slots of their beat grid,
 * split at barlines and into standard values. Returns pieces { gridStart, slot, value, midi, tiedToNext },
 * midi null for rests; pieces of one note are tied together.
 */
export function notatedPieces(playedNotes, now, eighthMs) {
  const pieces = [];
  playedNotes.forEach((note, i) => {
    const next = playedNotes[i + 1];
    const nextInGrid = next && next.gridStart === note.gridStart ? next : null;
    const end = noteEndSlot(note, nextInGrid, now, eighthMs);
    addPieces(pieces, note.gridStart, note.slot, end, note.midi);
    // No rests towards a note on another grid (after a tempo change): the gap is not on either grid
    const restEnd = nextInGrid ? nextInGrid.slot : next ? end : trailingRestEnd(note, end, now, eighthMs);
    addPieces(pieces, note.gridStart, end, restEnd, null);
  });
  return pieces;
}

/** Slot where the note ends: its end (or now) on the grid, at least one eighth, at most the next note. */
function noteEndSlot(note, nextInGrid, now, eighthMs) {
  const end = Math.max(note.slot + 1, Math.round(((note.end ?? now) - note.gridStart) / eighthMs));
  return nextInGrid ? Math.min(end, nextInGrid.slot) : end;
}

/** Rests after the last note run until now. */
function trailingRestEnd(note, end, now, eighthMs) {
  if (note.end === null) return end;
  return Math.max(end, Math.floor((now - note.gridStart) / eighthMs));
}

/** Appends the pieces covering slots [from, to): a note (midi) or rests (midi null). */
function addPieces(pieces, gridStart, from, to, midi) {
  const values = midi === null ? REST_VALUES : NOTE_VALUES;
  const first = pieces.length;
  for (let slot = from; slot < to;) {
    const barline = (Math.floor(slot / SLOTS_PER_MEASURE) + 1) * SLOTS_PER_MEASURE;
    const value = values.find(v => v.slots <= Math.min(to, barline) - slot);
    pieces.push({ gridStart, slot, value, midi, tiedToNext: false });
    slot += value.slots;
  }
  if (midi === null) return;
  for (let i = first; i < pieces.length - 1; i++) pieces[i].tiedToNext = true;
}

/** Two consecutive eighth notes (not rests) on the same beat, to be joined by a beam. */
export function isBeamedPair(a, b) {
  const eighth = piece => piece.midi !== null && piece.value.slots === 1;
  return eighth(a) && eighth(b)
    && a.gridStart === b.gridStart
    && b.slot === a.slot + 1
    && Math.floor(a.slot / 2) === Math.floor(b.slot / 2);
}
