import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNoteTracker } from './note-tracker.js';

const FRAME_MS = 10;
const LOUD = 0.1;

/** Notes ({ midi, start, end }) the tracker finds in frames ([midi, level]), one every FRAME_MS. */
function track(frames) {
  const notes = [];
  const update = createNoteTracker({ onStart: note => notes.push(note) });
  frames.forEach(([midi, level], i) => update(i * FRAME_MS, midi, level));
  return notes;
}

/** Frames lasting ms at a steady pitch (null for silence) and level. */
const sound = (midi, ms, level = midi === null ? 0 : LOUD) => Array(ms / FRAME_MS).fill([midi, level]);

/** Frames lasting ms whose pitch glides from one MIDI number to another. */
const glide = (from, to, ms) => Array.from({ length: ms / FRAME_MS }, (_, i) => [from + (to - from) * i * FRAME_MS / ms, LOUD]);

test('a steady note starts when it began', () => {
  assert.deepEqual(track(sound(60.2, 200)), [{ midi: 60, start: 0, end: null }]);
});

test('a sound shorter than the settle time is ignored', () => {
  assert.deepEqual(track([...sound(60, 40), ...sound(null, 400)]), []);
});

test('a silence longer than the grace time ends the note at the last pitched frame', () => {
  assert.deepEqual(track([...sound(60, 200), ...sound(null, 400)]), [{ midi: 60, start: 0, end: 190 }]);
});

test('a short dropout at full level does not split the note', () => {
  assert.deepEqual(track([...sound(60, 200), ...sound(null, 50, LOUD), ...sound(60, 200)]), [{ midi: 60, start: 0, end: null }]);
});

test('a repeated note tongued with a short dip in level counts twice', () => {
  const notes = track([...sound(60, 300), ...sound(null, 50), ...sound(60, 300)]);
  assert.deepEqual(notes.map(n => n.start), [0, 300]);
});

test('a dip in level splits notes even while the pitch is still heard', () => {
  const notes = track([...sound(60, 300), ...sound(60, 30, LOUD / 5), ...sound(62, 300)]);
  assert.deepEqual(notes.map(n => [n.midi, n.start, n.end]), [[60, 0, 300], [62, 300, null]]);
});

test('a scooped attack counts as one note at its median pitch', () => {
  assert.deepEqual(track([...glide(66.6, 67.8, 200), ...sound(67.8, 300)]), [{ midi: 68, start: 0, end: null }]);
});

test('a slur of a whole tone or more without a dip starts a new note', () => {
  const notes = track([...sound(60, 300), ...sound(62, 300)]);
  assert.deepEqual(notes.map(n => [n.midi, n.start]), [[60, 0], [62, 300]]);
});

test('a slow decay of the level does not split the note', () => {
  const decay = Array.from({ length: 100 }, (_, i) => [60, LOUD * (1 - i / 120)]);
  assert.equal(track(decay).length, 1);
});
