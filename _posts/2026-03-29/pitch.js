// Pitch helpers for Horn Hero: microphone capture, pitch detection, smoothing, note naming and grading.
// Pitches are MIDI numbers at concert pitch; the game adds its own transposition.

const A4_FREQ = 440;
const A4_MIDI = 69;
const MEDIAN_VOICED = 3;  // detections needed in the window to count as a pitch, not silence
// Spelled with flats except F#, the usual spelling in horn parts
const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const VEX_KEYS = [
  { k: 'c', a: null }, { k: 'db', a: 'b' }, { k: 'd', a: null },
  { k: 'eb', a: 'b' }, { k: 'e', a: null }, { k: 'f', a: null },
  { k: 'f#', a: '#' }, { k: 'g', a: null }, { k: 'ab', a: 'b' },
  { k: 'a', a: null }, { k: 'bb', a: 'b' }, { k: 'b', a: null },
];

/** Level (RMS) below which a frame is silent. */
export const SILENCE_RMS = 0.012;
/** Detections the median filter looks at: spikes shorter than half of this are dropped. */
export const MEDIAN_FRAMES = 5;
/** Samples in each analysed frame. */
export const BUFFER_SIZE = 4096;
/**
 * Samples the analyser keeps. A frame is the oldest BUFFER_SIZE of them, as getFloatTimeDomainData
 * drops the rest, so detections lag the sound by ANALYSER_SIZE - BUFFER_SIZE samples.
 */
export const ANALYSER_SIZE = 2 * BUFFER_SIZE;
// Runs in an AudioWorklet, to record every sample rather than one frame per animation frame
const RECORDER_WORKLET = `registerProcessor('recorder', class extends AudioWorkletProcessor {
  process([input]) {
    if (input.length) this.port.postMessage(input[0].slice());
    return true;
  }
});`;

// ── Pitch ──────────────────────────────────────────────────────────────────
function rms(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

/** Autocorrelation pitch detector: frequency in Hz, or -1 when silent or unpitched. */
export function detectPitch(buf, sampleRate) {
  if (rms(buf) < SILENCE_RMS) return -1;
  const half = Math.floor(buf.length / 2);
  let bestOffset = -1, bestCorr = 0, lastCorr = 1;
  let foundGood = false;
  const corrs = new Float32Array(half);

  for (let o = 1; o < half; o++) {
    let c = 0, n0 = 0, no = 0;
    for (let i = 0; i < half; i++) {
      c += buf[i] * buf[i + o];
      n0 += buf[i] * buf[i];
      no += buf[i + o] * buf[i + o];
    }
    const denom = Math.sqrt(n0 * no);
    corrs[o] = denom > 0 ? c / denom : 0;

    if (corrs[o] > 0.9 && corrs[o] > lastCorr) {
      foundGood = true;
      if (corrs[o] > bestCorr) { bestCorr = corrs[o]; bestOffset = o; }
    } else if (foundGood) {
      if (bestOffset > 1 && bestOffset < half - 1) {
        const shift = (corrs[bestOffset + 1] - corrs[bestOffset - 1])
                    / (2 * (2 * corrs[bestOffset] - corrs[bestOffset - 1] - corrs[bestOffset + 1]));
        return sampleRate / (bestOffset + shift);
      }
      return sampleRate / bestOffset;
    }
    lastCorr = corrs[o];
  }
  if (bestCorr > 0.01 && bestOffset > 0) return sampleRate / bestOffset;
  return -1;
}

/**
 * Median of the recent detections (MIDI numbers, null when silent), or null when fewer than
 * MEDIAN_VOICED of them have a pitch. Spikes lasting a frame or two (octave jumps, noise) are ignored.
 */
export function medianPitch(recent) {
  const voiced = recent.filter(m => m !== null).sort((a, b) => a - b);
  if (voiced.length < MEDIAN_VOICED) return null;
  return voiced[Math.floor(voiced.length / 2)];
}

/** Concert MIDI number (fractional) for a frequency. */
export function freqToMidi(freq) {
  return A4_MIDI + 12 * Math.log2(freq / A4_FREQ);
}

/** Frequency in Hz for a concert MIDI number. */
export function midiToFreq(midi) {
  return A4_FREQ * 2 ** ((midi - A4_MIDI) / 12);
}

/** A frame of audio: { level } is the RMS, { freq } the detected pitch in Hz or -1. */
export function readFrame(buf, sampleRate) {
  return { level: rms(buf), freq: detectPitch(buf, sampleRate) };
}

// ── Microphone ─────────────────────────────────────────────────────────────
/**
 * Opens the microphone; resolves to a mic whose read() returns the latest frame (see readFrame),
 * whose settings are those of the audio track,
 * and whose startRecording() resolves to a recording whose stop() returns { samples, sampleRate }.
 */
export async function openMic() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = ANALYSER_SIZE;
  const source = audioCtx.createMediaStreamSource(stream);
  source.connect(analyser);
  const buf = new Float32Array(BUFFER_SIZE);
  return {
    /** Processing the browser applied to the microphone (noise suppression, gain control...). */
    settings: stream.getAudioTracks()[0].getSettings(),
    read() {
      analyser.getFloatTimeDomainData(buf);
      return readFrame(buf, audioCtx.sampleRate);
    },
    async startRecording() {
      const url = URL.createObjectURL(new Blob([RECORDER_WORKLET], { type: 'text/javascript' }));
      await audioCtx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      // No outputs: the node is a sink, processed without being connected to the speakers
      const recorder = new AudioWorkletNode(audioCtx, 'recorder', { numberOfOutputs: 0 });
      const chunks = [];
      recorder.port.onmessage = e => chunks.push(e.data);
      source.connect(recorder);
      return {
        stop() {
          source.disconnect(recorder);
          recorder.port.onmessage = null;
          const samples = new Float32Array(chunks.reduce((n, chunk) => n + chunk.length, 0));
          let offset = 0;
          for (const chunk of chunks) {
            samples.set(chunk, offset);
            offset += chunk.length;
          }
          return { samples, sampleRate: audioCtx.sampleRate };
        },
      };
    },
    close() {
      source.disconnect();
      stream.getTracks().forEach(t => t.stop());
      audioCtx.close();
    },
  };
}

// ── Note naming ────────────────────────────────────────────────────────────
export function midiLabel(midi) {
  return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

/** Note entry ({ key, acc, midi, label }) for a MIDI number, spelled like midiLabel. */
export function noteEntry(midi) {
  const { k, a } = VEX_KEYS[((midi % 12) + 12) % 12];
  return { key: `${k}/${Math.floor(midi / 12) - 1}`, acc: a, midi, label: midiLabel(midi) };
}

export function formatCents(cents) {
  return (cents >= 0 ? '+' : '') + cents + '¢';
}

/** Accuracy grade for a deviation from the target note, or null beyond 50 cents. */
export function grade(cents) {
  const abs = Math.abs(cents);
  if (abs <= 10) return { label: 'Perfect!', cls: 'perfect', pts: 100 };
  if (abs <= 25) return { label: 'Good', cls: 'good', pts: 70 };
  if (abs <= 50) return { label: 'Close', cls: 'close', pts: 40 };
  return null;
}
