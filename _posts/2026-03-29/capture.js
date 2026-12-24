// Debug captures for Horn Hero: the raw microphone audio as 16-bit mono WAV, to replay offline.

const WAV_HEADER_BYTES = 44;
const INT16_MAX = 0x7fff;

/** 16-bit mono PCM WAV bytes for samples in [-1, 1]. */
export function encodeWav(samples, sampleRate) {
  const view = new DataView(new ArrayBuffer(WAV_HEADER_BYTES + 2 * samples.length));
  const writeText = (offset, text) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  writeText(0, 'RIFF');
  view.setUint32(4, WAV_HEADER_BYTES - 8 + 2 * samples.length, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);  // fmt chunk size
  view.setUint16(20, 1, true);   // PCM
  view.setUint16(22, 1, true);   // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, 2 * sampleRate, true);  // bytes per second
  view.setUint16(32, 2, true);   // bytes per frame
  view.setUint16(34, 16, true);  // bits per sample
  writeText(36, 'data');
  view.setUint32(40, 2 * samples.length, true);
  samples.forEach((s, i) => view.setInt16(WAV_HEADER_BYTES + 2 * i, Math.round(Math.max(-1, Math.min(1, s)) * INT16_MAX), true));
  return new Uint8Array(view.buffer);
}

/** { samples, sampleRate } of WAV bytes written by encodeWav. */
export function decodeWav(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const format = String.fromCharCode(...bytes.subarray(8, 16));
  if (format !== 'WAVEfmt ' || view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1 || view.getUint16(34, true) !== 16) {
    throw new Error(`Not a 16-bit mono PCM WAV written by encodeWav: format ${format}`);
  }
  const length = view.getUint32(40, true) / 2;
  const samples = Float32Array.from({ length }, (_, i) => view.getInt16(WAV_HEADER_BYTES + 2 * i, true) / INT16_MAX);
  return { samples, sampleRate: view.getUint32(24, true) };
}
