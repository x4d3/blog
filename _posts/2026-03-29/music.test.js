import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, describeInterval, isBeamedPair, isNatural, notatedPieces, pickRound, spellTarget } from './music.js';
import { noteEntry } from './pitch.js';

const EIGHTH_MS = 250;  // 120 BPM

/** Deterministic random in [0, 1), so rounds are reproducible. */
function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
}

/** A played note from slot to slot (end null while sounding), on the grid starting at 0. */
function played(midi, fromSlot, toSlot, gridStart = 0) {
  return { midi, gridStart, slot: fromSlot, start: gridStart + fromSlot * EIGHTH_MS, end: toSlot === null ? null : gridStart + toSlot * EIGHTH_MS };
}

/** Pieces as compact strings: "60:q." for a dotted quarter C4, "r:8" for an eighth rest, "~" when tied. */
function summarize(pieces) {
  return pieces.map(p => `${p.midi ?? 'r'}:${p.value.code}${p.value.dotted ? '.' : ''}${p.tiedToNext ? '~' : ''}`);
}

test('spellTarget counts letter names from the start note', () => {
  const cases = [[64, 4, 'G#4'], [77, -6, 'Cb5'], [73, 6, 'G5'], [66, 11, 'E#5'], [59, 1, 'C4']];
  assert.deepEqual(cases.map(([start, semis]) => spellTarget(noteEntry(start), start + semis, semis).label), cases.map(c => c[2]));
});

test('spellTarget gives the VexFlow key and accidental', () => {
  assert.deepEqual(spellTarget(noteEntry(64), 68, 4), { key: 'g#/4', acc: '#', midi: 68, label: 'G#4' });
});

test('describeInterval uses the right article and arrow', () => {
  assert.equal(describeInterval({ semis: 4, direction: 1 }), 'up a major 3rd ↑');
  assert.equal(describeInterval({ semis: 12, direction: -1 }), 'down an octave ↓');
});

test('pickRound in notes mode stays in range, on naturals for easy, and never repeats', () => {
  const random = seededRandom(1);
  let previous = null;
  for (let i = 0; i < 200; i++) {
    const round = pickRound({ mode: 'notes', level: LEVELS.easy, previous, random });
    assert.ok(round.target >= LEVELS.easy.low && round.target <= LEVELS.easy.high, `target ${round.target}`);
    assert.ok(isNatural(round.target), `target ${round.target}`);
    assert.notEqual(round.target, previous?.target);
    previous = round;
  }
});

test('pickRound in intervals mode uses the level intervals and keeps the target in range', () => {
  const random = seededRandom(2);
  let previous = null;
  for (let i = 0; i < 200; i++) {
    const round = pickRound({ mode: 'intervals', level: LEVELS.medium, previous, random });
    assert.ok(LEVELS.medium.intervals.includes(round.semis), `semis ${round.semis}`);
    assert.equal(round.target, round.start + round.direction * round.semis);
    assert.ok(round.target >= LEVELS.medium.low && round.target <= LEVELS.medium.high, `target ${round.target}`);
    assert.ok(!(round.start === previous?.start && round.target === previous?.target), 'repeated round');
    previous = round;
  }
});

test('notatedPieces puts a rest between two notes', () => {
  const pieces = notatedPieces([played(60, 0, 2), played(62, 4, 6)], 6 * EIGHTH_MS, EIGHTH_MS);
  assert.deepEqual(summarize(pieces), ['60:q', 'r:q', '62:q']);
});

test('notatedPieces ties a note across the barline', () => {
  const pieces = notatedPieces([played(60, 6, 10)], 10 * EIGHTH_MS, EIGHTH_MS);
  assert.deepEqual(summarize(pieces), ['60:q~', '60:q']);
});

test('notatedPieces writes 3 eighths as a dotted quarter', () => {
  const pieces = notatedPieces([played(60, 0, 3)], 3 * EIGHTH_MS, EIGHTH_MS);
  assert.deepEqual(summarize(pieces), ['60:q.']);
});

test('notatedPieces writes 5 eighths as a half tied to an eighth', () => {
  const pieces = notatedPieces([played(60, 0, 5)], 5 * EIGHTH_MS, EIGHTH_MS);
  assert.deepEqual(summarize(pieces), ['60:h~', '60:8']);
});

test('notatedPieces adds rests after the last note until now', () => {
  const pieces = notatedPieces([played(60, 0, 2)], 4 * EIGHTH_MS, EIGHTH_MS);
  assert.deepEqual(summarize(pieces), ['60:q', 'r:q']);
});

test('notatedPieces extends a sounding note until now', () => {
  const pieces = notatedPieces([played(60, 0, null)], 4 * EIGHTH_MS, EIGHTH_MS);
  assert.deepEqual(summarize(pieces), ['60:h']);
});

test('notatedPieces adds no rests towards a note on another grid', () => {
  const pieces = notatedPieces([played(60, 0, 2), played(62, 0, 2, 10_000)], 10_000 + 2 * EIGHTH_MS, EIGHTH_MS);
  assert.deepEqual(summarize(pieces), ['60:q', '62:q']);
});

test('isBeamedPair joins two eighth notes on the same beat', () => {
  const [a, b] = notatedPieces([played(60, 0, 1), played(62, 1, 2)], 2 * EIGHTH_MS, EIGHTH_MS);
  assert.ok(isBeamedPair(a, b));
});

test('isBeamedPair does not join eighth notes across a beat', () => {
  const [, a, b] = notatedPieces([played(60, 0, 1), played(62, 1, 2), played(64, 2, 3)], 3 * EIGHTH_MS, EIGHTH_MS);
  assert.ok(!isBeamedPair(a, b));
});

test('isBeamedPair does not join an eighth rest', () => {
  const [, rest, note] = notatedPieces([played(60, 0, 2), played(62, 3, 4)], 4 * EIGHTH_MS, EIGHTH_MS);
  assert.ok(!isBeamedPair(rest, note));
});
