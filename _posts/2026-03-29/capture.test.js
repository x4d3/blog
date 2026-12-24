import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeWav, encodeWav } from './capture.js';

test('decodeWav reads back what encodeWav wrote, to 16-bit precision', () => {
  const samples = Float32Array.from([0, 0.5, -0.5, 1, -1]);
  const decoded = decodeWav(encodeWav(samples, 48000));
  assert.equal(decoded.sampleRate, 48000);
  assert.ok(samples.every((s, i) => Math.abs(decoded.samples[i] - s) < 1e-4), `${decoded.samples}`);
});

test('encodeWav clips samples outside [-1, 1]', () => {
  assert.deepEqual([...decodeWav(encodeWav(Float32Array.from([2, -2]), 8000)).samples], [1, -1]);
});

test('decodeWav rejects other formats', () => {
  const bytes = encodeWav(new Float32Array(1), 8000);
  new DataView(bytes.buffer).setUint16(22, 2, true);  // stereo
  assert.throws(() => decodeWav(bytes), /Not a 16-bit mono PCM WAV/);
});
