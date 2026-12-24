// Note segmentation for Horn Hero's playground, without any DOM: smoothed pitches and levels in, notes out.
// Notes are split by articulation (a dip in level, or a silence) rather than by pitch, as attacks often
// scoop up to a semitone: a note's pitch is the median of what was heard since it started.
import { SILENCE_RMS } from './pitch.js';

const SETTLE_MS = 60;        // pitched sound needed before a note shows, so noise doesn't count
const GRACE_MS = 150;        // dropouts shorter than this don't end the note
const DIP_FRACTION = 0.35;   // the level falling below this fraction of the note's peak...
const RECOVERY_RATIO = 2;    // ...then rising to this multiple of the dip's lowest level is a new attack
const SLUR_SEMITONES = 1.5;  // a pitch this far from the note's, without a dip, is a new (slurred) note

/** Median of the numbers. */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Tracker turning, for each frame, the smoothed pitch (MIDI number, null when silent) and the level (RMS)
 * into notes { midi, start, end }. onStart(note) is called once the note has had SETTLE_MS of pitch;
 * the tracker then keeps updating the note's midi (the semitone of the median pitch so far), and sets
 * its end on the next attack, slur, or after more than GRACE_MS of silence. Returns update(now, midi, level).
 */
export function createNoteTracker({ onStart }) {
  let segment = null;  // sound since the last attack: { start, pitches: [{ t, midi }], peak, dip, slur, note }
  let lastHeard = -Infinity;

  const startSegment = (start, level) => {
    if (segment?.note) segment.note.end = start;
    segment = { start, pitches: [], peak: level, dip: null, slur: null, note: null };
  };

  const followLevel = (now, level) => {
    segment.peak = Math.max(segment.peak, level);
    if (level < DIP_FRACTION * segment.peak && (!segment.dip || level < segment.dip.level)) segment.dip = { t: now, level };
    if (segment.dip && level >= RECOVERY_RATIO * segment.dip.level && level >= SILENCE_RMS) startSegment(segment.dip.t, level);
  };

  /** Starts a new note when the pitch has stayed SLUR_SEMITONES away from the note's for SETTLE_MS. */
  const followSlur = (now, midi) => {
    if (!segment.note || Math.abs(midi - segment.note.midi) < SLUR_SEMITONES) {
      segment.slur = null;
      return;
    }
    segment.slur ??= now;
    if (now - segment.slur < SETTLE_MS) return;
    const start = segment.slur;
    const pitches = segment.pitches.filter(p => p.t >= start);
    startSegment(start, segment.peak);
    segment.pitches = pitches;
  };

  return function update(now, midi, level) {
    if (midi === null) {
      if (now - lastHeard <= GRACE_MS) {
        if (segment) followLevel(now, level);
        return;
      }
      if (segment?.note) segment.note.end = lastHeard;
      segment = null;
      return;
    }
    if (!segment) startSegment(now, level);
    lastHeard = now;
    followLevel(now, level);
    followSlur(now, midi);
    segment.pitches.push({ t: now, midi });
    const semitone = Math.round(median(segment.pitches.map(p => p.midi)));
    if (segment.note) {
      segment.note.midi = semitone;
    } else if (now - segment.pitches[0].t >= SETTLE_MS) {
      segment.note = { midi: semitone, start: segment.start, end: null };
      onStart(segment.note);
    }
  };
}
