import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectPitch, formatCents, freqToMidi, grade, medianPitch, midiLabel, midiToFreq, noteEntry } from './pitch.js';

const SAMPLE_RATE = 44100;

function sine(freq, length = 4096) {
  return Float32Array.from({ length }, (_, i) => 0.5 * Math.sin(2 * Math.PI * freq * i / SAMPLE_RATE));
}

test('freqToMidi puts A4 at 69 and an octave at 12 semitones', () => {
  assert.equal(freqToMidi(440), 69);
  assert.equal(freqToMidi(880), 81);
});

test('midiToFreq inverts freqToMidi', () => {
  assert.ok(Math.abs(midiToFreq(freqToMidi(311.13)) - 311.13) < 1e-9);
});

test('detectPitch finds the frequency of a sine within 1 Hz', () => {
  for (const freq of [110, 220, 349.23, 440, 698.46]) {
    assert.ok(Math.abs(detectPitch(sine(freq), SAMPLE_RATE) - freq) < 1, `${freq} Hz`);
  }
});

test('detectPitch returns -1 for silence', () => {
  assert.equal(detectPitch(new Float32Array(4096), SAMPLE_RATE), -1);
});

test('medianPitch ignores a one-frame spike', () => {
  assert.equal(medianPitch([60, 60, 84, 60, 60]), 60);
});

test('medianPitch ignores a one-frame dropout', () => {
  assert.equal(medianPitch([67, 67, null, 67, 67]), 67);
});

test('medianPitch is silent with fewer than 3 pitched detections', () => {
  assert.equal(medianPitch([null, null, null, 60, 60]), null);
});

test('midiLabel spells with flats except F#', () => {
  assert.deepEqual([60, 61, 63, 66, 68, 70].map(midiLabel), ['C4', 'Db4', 'Eb4', 'F#4', 'Ab4', 'Bb4']);
});

test('noteEntry gives the VexFlow key and accidental', () => {
  assert.deepEqual(noteEntry(70), { key: 'bb/4', acc: 'b', midi: 70, label: 'Bb4' });
});

test('noteEntry has no accidental for a natural note', () => {
  assert.equal(noteEntry(48).acc, null);
});

test('formatCents always shows the sign', () => {
  assert.deepEqual([5, 0, -3].map(formatCents), ['+5¢', '+0¢', '-3¢']);
});

test('grade uses 10, 25 and 50 cent thresholds in both directions', () => {
  assert.deepEqual([10, -10, 11, 25, 26, -50].map(c => grade(c).label), ['Perfect!', 'Perfect!', 'Good', 'Good', 'Close', 'Close']);
});

test('grade is null beyond 50 cents', () => {
  assert.equal(grade(51), null);
});
