// Replays a Horn Hero debug capture (the .wav and .json saved with ?debug) through the same pitch detection
// and note tracking as the page, at the browser's frame times, and prints the notes it finds.
// Usage: node scripts/horn-hero-replay.js horn-hero-<time>.wav [--frames]
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { decodeWav } from '../_posts/2026-03-29/capture.js';
import { createNoteTracker } from '../_posts/2026-03-29/note-tracker.js';
import { ANALYSER_SIZE, BUFFER_SIZE, MEDIAN_FRAMES, freqToMidi, medianPitch, midiLabel, readFrame } from '../_posts/2026-03-29/pitch.js';

const { values: options, positionals: [wavPath] } = parseArgs({ allowPositionals: true, options: { frames: { type: 'boolean' } } });
if (!wavPath) throw new Error('Usage: node scripts/horn-hero-replay.js <capture.wav> [--frames]');
const { samples, sampleRate } = decodeWav(readFileSync(wavPath));
const { tempo, transpose, micSettings, frames: browserFrames } = JSON.parse(readFileSync(wavPath.replace(/\.wav$/, '.json'), 'utf8'));
const beatMs = 60000 / tempo;

console.log(`${(samples.length / sampleRate).toFixed(1)} s at ${sampleRate} Hz, ${browserFrames.length} frames, ♩ = ${tempo}, transpose ${transpose}`);
console.log('mic settings:', JSON.stringify(micSettings));

const notes = [];
const trackNote = createNoteTracker({
  onStart: note => notes.push(note),
});
let detections = [];
const format = value => value === null ? '—' : midiLabel(Math.round(value));
if (options.frames) console.log('t ms\tbrowser level\tbrowser freq\tbrowser note\treplay level\treplay freq\treplay note');
for (const browser of browserFrames) {
  // The frame the analyser gave at that time: the oldest BUFFER_SIZE of its last ANALYSER_SIZE samples
  const from = Math.round(browser.t / 1000 * sampleRate) - ANALYSER_SIZE;
  if (from < 0 || from + BUFFER_SIZE > samples.length) continue;
  const { level, freq } = readFrame(samples.subarray(from, from + BUFFER_SIZE), sampleRate);
  detections = [...detections, freq > 0 ? freqToMidi(freq) + transpose : null].slice(-MEDIAN_FRAMES);
  const midi = medianPitch(detections);
  trackNote(browser.t, midi, level);
  if (options.frames) {
    console.log([browser.t, browser.level, browser.freq, format(browser.midi), level.toFixed(4), freq.toFixed(2), format(midi)].join('\t'));
  }
}

console.log(`\n${notes.length} notes (written pitch):`);
for (const { midi, start, end } of notes) {
  const length = end === null ? 'until the end' : `${Math.round(end - start)} ms = ${((end - start) / beatMs).toFixed(2)} beats`;
  console.log(`  ${(start / 1000).toFixed(2)} s  ${midiLabel(midi).padEnd(4)} ${length}`);
}
