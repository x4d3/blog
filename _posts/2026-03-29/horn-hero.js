// Horn Hero: screens, game loop and drawing. Music logic is in music.js, pitch detection in pitch.js.
import { MEDIAN_FRAMES, formatCents, freqToMidi, grade, medianPitch, midiLabel, midiToFreq, noteEntry, openMic } from './pitch.js';
import { encodeWav } from './capture.js';
import { createNoteTracker } from './note-tracker.js';
import { BEATS_PER_MEASURE, LEVELS, describeInterval, isBeamedPair, isNatural, notatedPieces, pickRound } from './music.js';

const TOTAL_ROUNDS  = 10;
const HOLD_MS       = 1000;  // how long to hold the start note
const HOLD_GRACE_MS = 150;   // dropouts shorter than this don't reset the hold
const MOVE_TIME_MS  = 6000;  // time to reach the target once the hold is done
const SETTLE_MS     = 250;   // a new note must be steady this long to count
const GAME_MS_PER_PX = 14;   // games: trace scroll speed; a wider screen shows more time
const PX_PER_BEAT   = 70;    // playground: scroll by the tempo, so a beat always takes the same space
const TRACE_MARGIN  = { notes: 4, intervals: 2 };  // semitones shown around the challenge notes
const FOLLOW_MARGIN = 2;     // playground: semitones shown around the notes heard
const FOLLOW_SPAN   = 12;    // playground: smallest range shown, in semitones
const FOLLOW_EASING = 0.08;  // playground: how quickly the range follows the player, per frame
const STAVE_HEIGHT  = 180;
const NOTE_OFFSET   = 14;    // playground: notes start just left of the newest point
const MIN_TEMPO     = 30;
const MAX_TEMPO     = 240;
const DEFAULT_TEMPO = 60;
const PULSE_FLASH_MS    = 120;  // playground: how long the pulse dot lights up on each beat
const BEAT_DOT_GAP      = 10;   // playground: beat dots sit this far above the stave
const NOTEHEAD_CENTER   = 6;    // playground: from a note's x to the middle of its head
const BARLINE_GAP   = 6;     // playground: barline sits this far left of the downbeat note
const DEFAULT_TRANSPOSE = 7;  // horn in F
const URL_PARAMS    = { transpose: 'transpose', tempo: 'bpm', debug: 'debug' };  // settings kept in the page URL
const TAP_WINDOW_MS = 3000;  // taps older than this don't count towards the tapped tempo
const LABEL_GAP_PX  = 11;    // trace: smallest vertical gap between note labels
const COLOR_START   = '#3498db';
const COLOR_TARGET  = '#27ae60';
const COLOR_WRONG   = '#e74c3c';
const COLOR_HINT    = '#aaaaaa';

// ── State ──────────────────────────────────────────────────────────────────
const choices  = { mode: 'notes', difficulty: 'easy' };
let transpose  = DEFAULT_TRANSPOSE;  // semitones from concert to written pitch
let showTarget = false;
let state      = 'idle';  // idle | hold | move | feedback | done | playground
let mic        = null;
let animFrame  = null;
let roundIndex = 0;
let totalScore = 0;
let roundResults = [];  // result label of each round
let round      = null;    // { start, startEntry, target, targetEntry }, start null in notes mode
let revealed   = false;   // target shown on the trace
let trace      = [];      // [{ t, midi }] with midi null when silent
let holdStart  = null;
let lastMatch  = 0;
let moveStart  = 0;
let candidate  = null;    // { semitone, since, samples } for the note being settled
// playground: recognised notes, end null while sounding; slot counts eighths from gridStart
let playedNotes = [];     // [{ midi, start, end, gridStart, slot }]
let trackNote   = null;   // playground: note tracker, fed the pitch of each frame
let capture     = null;   // playground in debug mode: { recording, start, frames } once recording
let followView  = null;   // playground: { low, high } semitone range of the trace
let staveCtx    = null;   // playground: VexFlow canvas context
let staveWidth  = 0;
let staveRenderer = null; // playground: VexFlow canvas renderer, resized with the page
let tempo       = DEFAULT_TEMPO;  // playground: beats per minute, for note durations
let detections  = [];     // last MEDIAN_FRAMES raw detections (MIDI or null)
let gridStart   = null;   // playground: time of beat 1 of the first measure, when the metronome (re)started
let tapTimes    = [];     // playground: recent taps on the Tap button

const $ = id => document.getElementById(id);
// ?debug in the URL adds a button to the playground saving what the microphone heard, for replaying offline
const debugMode = new URLSearchParams(window.location.search).has(URL_PARAMS.debug);

// ── VexFlow ────────────────────────────────────────────────────────────────
function getFlow() {
  if (window.Vex && window.Vex.Flow) return window.Vex.Flow;
  if (window.VexFlow && window.VexFlow.Flow) return window.VexFlow.Flow;
  return window.VexFlow || null;
}

/** Clears the container and draws an empty treble stave in it. */
function makeStave(container, Flow) {
  container.innerHTML = '';
  const w = container.clientWidth || 320;
  const renderer = new Flow.Renderer(container, Flow.Renderer.Backends.SVG);
  renderer.resize(w, STAVE_HEIGHT);
  const ctx = renderer.getContext();
  const stave = new Flow.Stave(10, 50, w - 20);
  stave.addClef('treble');
  stave.setContext(ctx).draw();
  return { ctx, stave, w };
}

/** Stave note for a note entry: a whole note unless another VexFlow duration ('8', 'q', 'h') is given. */
function makeStaveNote(Flow, note, { color = null, duration = 'w' } = {}) {
  const sn = new Flow.StaveNote({ clef: 'treble', keys: [note.key], duration, autoStem: true });
  const style = color && { fillStyle: color, strokeStyle: color };
  if (style) sn.setStyle(style);
  if (note.acc) {
    const acc = new Flow.Accidental(note.acc);
    if (style) acc.setStyle(style);
    sn.addModifier(acc, 0);
  }
  return sn;
}

function makeVoice(Flow, staveNotes) {
  return new Flow.Voice({ num_beats: 4, beat_value: 4 }).setStrict(false).addTickables(staveNotes);
}

// ── Stave ──────────────────────────────────────────────────────────────────
/** Draws the given notes ({ entry, color }) left to right. */
function drawNotes(notes) {
  const Flow = getFlow();
  if (!Flow) return;
  const { ctx, stave, w } = makeStave($('vex'), Flow);
  const voice = makeVoice(Flow, notes.map(n => makeStaveNote(Flow, n.entry, { color: n.color })));
  new Flow.Formatter().joinVoices([voice]).format([voice], w - 70);
  voice.draw(ctx, stave);
}

/** The start note as a stave note list: empty in notes mode. */
function startNotes() {
  return round.startEntry ? [{ entry: round.startEntry }] : [];
}

function drawChallenge() {
  if (!round.startEntry) {
    drawNotes([{ entry: round.targetEntry }]);
    return;
  }
  const notes = startNotes();
  if (showTarget) notes.push({ entry: round.targetEntry, color: COLOR_HINT });
  drawNotes(notes);
}

// ── Pitch trace ────────────────────────────────────────────────────────────
function drawTrace(now) {
  const canvas = $('trace');
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const { low, high } = traceView();
  const step = h / (high - low);
  const y = midi => h - (midi - low) * step;

  // Bands for the start and target notes, one semitone tall
  const band = (midi, color, label) => {
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = color;
    ctx.fillRect(0, y(midi) - step / 2, w, step);
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, 34, y(midi) - step / 2 + 11);
  };
  if (round && round.start !== null) band(round.start, COLOR_START, 'hold');
  if (round && (showTarget || revealed)) band(round.target, COLOR_TARGET, 'target');

  // Semitone grid, labelled on the natural notes
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let lastLabelY = Infinity;
  for (let m = Math.ceil(low); m <= Math.floor(high); m++) {
    const natural = isNatural(m);
    ctx.strokeStyle = natural ? '#dddddd' : '#f0f0f0';
    ctx.beginPath();
    ctx.moveTo(natural ? 30 : 0, y(m));
    ctx.lineTo(w, y(m));
    ctx.stroke();
    if (natural && lastLabelY - y(m) >= LABEL_GAP_PX) {
      ctx.fillStyle = '#888888';
      ctx.fillText(midiLabel(m), 4, y(m));
      lastLabelY = y(m);
    }
  }
  ctx.textBaseline = 'alphabetic';

  // Beat lines, darker on beat 1, in step with the pulse and barlines on the stave
  if (!round) {
    beatsInWindow(now).forEach(({ t, downbeat }) => {
      const mx = w - (now - t) / msPerPx();
      ctx.strokeStyle = downbeat ? '#cccccc' : '#eeeeee';
      ctx.beginPath();
      ctx.moveTo(mx, 0);
      ctx.lineTo(mx, h);
      ctx.stroke();
    });
  }

  // Pitch line: newest sample on the right, older samples scroll left
  const x = t => w - (now - t) / msPerPx();
  ctx.strokeStyle = '#212121';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let drawing = false;
  trace.forEach(({ t, midi }) => {
    if (midi === null) { drawing = false; return; }
    if (drawing) ctx.lineTo(x(t), y(midi));
    else ctx.moveTo(x(t), y(midi));
    drawing = true;
  });
  ctx.stroke();
  ctx.lineWidth = 1;

  const last = trace[trace.length - 1];
  if (last && last.midi !== null) {
    ctx.fillStyle = '#212121';
    ctx.beginPath();
    ctx.arc(w - 3, y(last.midi), 4, 0, 2 * Math.PI);
    ctx.fill();
  }
}

/** Scroll speed: fixed in the games, set by the tempo in the playground. */
function msPerPx() {
  return state === 'playground' ? 60000 / tempo / PX_PER_BEAT : GAME_MS_PER_PX;
}

/** How much time the trace shows: its width at the scroll speed. */
function traceWindowMs() {
  return $('trace').clientWidth * msPerPx();
}

/** Semitone range of the trace: around the challenge notes, or following the player in the playground. */
function traceView() {
  if (!round) return followView;
  const challenge = round.start === null ? [round.target] : [round.start, round.target];
  const margin = TRACE_MARGIN[choices.mode] + 0.5;
  return { low: Math.min(...challenge) - margin, high: Math.max(...challenge) + margin };
}

// ── Playground ─────────────────────────────────────────────────────────────
function startPlayground() {
  const Flow = getFlow();
  state = 'playground';
  playedNotes = [];
  trackNote = createNoteTracker({
    onStart: note => playedNotes.push(Object.assign(note, { gridStart, slot: Math.round((note.start - gridStart) / eighthMs()) })),
  });
  followView = { low: 59.5, high: 72.5 };
  gridStart = performance.now();
  staveWidth = 0;
  staveRenderer = new Flow.Renderer($('stave-canvas'), Flow.Renderer.Backends.CANVAS);
  staveCtx = staveRenderer.getContext();
  refreshNoteHint();
  if (debugMode) startCapture();
}

function updatePlayground(now, midi, level) {
  trackNote(now, midi, level);
  while (playedNotes.length > 1 && now - playedNotes[1].start > traceWindowMs()) playedNotes.shift();
}

// ── Debug capture ──────────────────────────────────────────────────────────
/** Records the microphone and every frame, to save them for replaying offline. */
async function startCapture() {
  const saveButton = $('save-capture-btn');
  saveButton.disabled = true;
  const recordedMic = mic;
  try {
    const recording = await recordedMic.startRecording();
    if (mic !== recordedMic) return;  // stopped meanwhile
    capture = { recording, start: performance.now(), frames: [] };
    saveButton.disabled = false;
  } catch (e) {
    $('note-hint').textContent = 'Recording failed: ' + e.message;
  }
}

/** Downloads the recording as WAV, and the frames and settings as JSON. */
function saveCapture() {
  const { samples, sampleRate } = capture.recording.stop();
  const name = 'horn-hero-' + new Date().toISOString().replace(/[:.]/g, '-');
  const details = { tempo, transpose, sampleRate, micSettings: mic.settings, userAgent: navigator.userAgent, frames: capture.frames };
  download(name + '.wav', new Blob([encodeWav(samples, sampleRate)], { type: 'audio/wav' }));
  download(name + '.json', new Blob([JSON.stringify(details)], { type: 'application/json' }));
}

function download(fileName, blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(link.href);
}

function eighthMs() {
  return 30000 / tempo;
}

function measureMs() {
  return 2 * BEATS_PER_MEASURE * eighthMs();
}

/** Beats of the metronome in the trace window: [{ t, downbeat }], downbeat on beat 1 of a measure. */
function beatsInWindow(now) {
  const beatMs = 2 * eighthMs();
  const beats = [];
  for (let i = Math.max(0, Math.ceil((now - traceWindowMs() - gridStart) / beatMs)); gridStart + i * beatMs <= now; i++) {
    beats.push({ t: gridStart + i * beatMs, downbeat: i % BEATS_PER_MEASURE === 0 });
  }
  return beats;
}

/** Lights the pulse dot at each beat, in red on beat 1. */
function updatePulse(now) {
  const beatMs = 2 * eighthMs();
  const beat = Math.floor((now - gridStart) / beatMs);
  $('pulse').classList.toggle('on', now - gridStart - beat * beatMs < PULSE_FLASH_MS);
  $('pulse').classList.toggle('downbeat', beat % BEATS_PER_MEASURE === 0);
}

/** Eases the trace range towards the notes heard in the window. */
function followPlayer() {
  const heard = trace.filter(p => p.midi !== null).map(p => p.midi);
  if (!heard.length) return;
  let low = Math.min(...heard) - FOLLOW_MARGIN;
  let high = Math.max(...heard) + FOLLOW_MARGIN;
  const missing = FOLLOW_SPAN - (high - low);
  if (missing > 0) {
    low -= missing / 2;
    high += missing / 2;
  }
  followView.low += (low - followView.low) * FOLLOW_EASING;
  followView.high += (high - followView.high) * FOLLOW_EASING;
}

/**
 * Draws the notation on a 4/4 stave, scrolling left in step with the trace:
 * barlines between measures, rests, ties, dotted values and beamed pairs of eighths.
 */
function drawScrollingNotes(now) {
  const Flow = getFlow();
  const width = $('vex-wrap').clientWidth;
  if (width !== staveWidth) {
    staveWidth = width;
    staveRenderer.resize(staveWidth, STAVE_HEIGHT);
  }
  staveCtx.clearRect(0, 0, staveWidth, STAVE_HEIGHT);
  const stave = new Flow.Stave(10, 50, staveWidth - 20).addClef('treble').addTimeSignature('4/4');
  stave.setContext(staveCtx).draw();
  const startX = stave.getNoteStartX();
  const xAt = t => staveWidth - (now - t) / msPerPx() - NOTE_OFFSET;

  const top = stave.getYForLine(0), bottom = stave.getYForLine(4);
  beatsInWindow(now).forEach(({ t, downbeat }) => {
    const x = xAt(t);
    if (x - BARLINE_GAP < startX) return;
    if (downbeat) {
      staveCtx.beginPath();
      staveCtx.moveTo(x - BARLINE_GAP, top);
      staveCtx.lineTo(x - BARLINE_GAP, bottom);
      staveCtx.stroke();
    }
    // Metronome pulse: a dot above the stave on each beat, bigger and darker on beat 1
    staveCtx.setFillStyle(downbeat ? '#212121' : '#aaaaaa');
    staveCtx.beginPath();
    staveCtx.arc(x + NOTEHEAD_CENTER, top - BEAT_DOT_GAP, downbeat ? 3 : 2, 0, 2 * Math.PI, false);
    staveCtx.fill();
  });
  staveCtx.setFillStyle('#000000');

  const pieces = notatedPieces(playedNotes, now, eighthMs()).map(piece => ({ ...piece, x: xAt(piece.gridStart + piece.slot * eighthMs()) }));
  const staveNotes = pieces.map(piece => (piece.x >= startX ? staveNoteFor(Flow, piece, stave, startX) : null));
  const pairs = pieces.slice(1)
    .map((piece, i) => ({ a: pieces[i], b: piece, first: staveNotes[i], last: staveNotes[i + 1] }))
    .filter(({ first, last }) => first && last);
  // Beams are created before drawing so the beamed notes skip their flags
  const beams = pairs.filter(({ a, b }) => isBeamedPair(a, b)).map(({ first, last }) => new Flow.Beam([first, last], true));
  const ties = pairs.filter(({ a }) => a.tiedToNext)
    .map(({ first, last }) => new Flow.StaveTie({ firstNote: first, lastNote: last, firstIndexes: [0], lastIndexes: [0] }));
  staveNotes.filter(Boolean).forEach(note => note.draw());
  beams.forEach(beam => beam.setContext(staveCtx).draw());
  ties.forEach(tie => tie.setContext(staveCtx).draw());
}

function staveNoteFor(Flow, piece, stave, startX) {
  const { code, dotted } = piece.value;
  const note = piece.midi === null
    ? new Flow.StaveNote({ clef: 'treble', keys: [code === 'w' ? 'd/5' : 'b/4'], duration: code + 'r' })
    : makeStaveNote(Flow, noteEntry(piece.midi), { duration: code });
  if (dotted) Flow.Dot.buildAndAttach([note], { all: true });
  new Flow.TickContext().addTickable(note).preFormat().setX(piece.x - startX);
  return note.setContext(staveCtx).setStave(stave);
}

// ── Timer bar (fills while holding, drains while moving) ───────────────────
function setBar(name, fraction, secs, cls) {
  const bar = $('timer-bar');
  $('timer-name').textContent = name;
  $('timer-secs').textContent = secs;
  bar.style.transition = 'none';
  bar.style.width = Math.max(0, Math.min(1, fraction)) * 100 + '%';
  bar.className = cls;
  bar.style.background = cls ? '' : fraction < 0.3 ? '#e74c3c' : fraction < 0.55 ? '#f39c12' : '#27ae60';
}

// ── Per-frame logic ────────────────────────────────────────────────────────
function frame() {
  animFrame = requestAnimationFrame(frame);
  const now = performance.now();
  const { level, freq } = mic.read();
  detections = [...detections, freq > 0 ? freqToMidi(freq) + transpose : null].slice(-MEDIAN_FRAMES);
  const midi = medianPitch(detections);
  // Times in ms from the start of the recording, rounded to keep the file small
  if (capture) capture.frames.push({ t: Math.round(10 * (now - capture.start)) / 10, level: Number(level.toFixed(4)), freq: Number(freq.toFixed(2)), midi });

  trace.push({ t: now, midi });
  while (trace.length && now - trace[0].t > traceWindowMs()) trace.shift();

  $('mic-bar').style.width = Math.min(100, level * 600) + '%';
  $('pitch-readout').textContent = midi === null
    ? '—'
    : midiLabel(Math.round(midi)) + ' ' + formatCents(Math.round((midi - Math.round(midi)) * 100))
      + '  ·  ' + midiToFreq(midi - transpose).toFixed(1) + ' Hz';

  if (state === 'hold') updateHold(now, midi);
  else if (state === 'move') updateMove(now, midi);
  else if (state === 'playground') {
    updatePlayground(now, midi, level);
    updatePulse(now);
    followPlayer();
    drawScrollingNotes(now);
  }
  drawTrace(now);
}

function updateHold(now, midi) {
  if (midi !== null && Math.round(midi) === round.start) {
    if (holdStart === null) holdStart = now;
    lastMatch = now;
  } else if (holdStart !== null && now - lastMatch > HOLD_GRACE_MS) {
    holdStart = null;
  }
  const held = holdStart === null ? 0 : now - holdStart;
  setBar('Hold ' + round.startEntry.label, held / HOLD_MS, '', 'hold');
  if (held < HOLD_MS) return;

  startMove(now);
  $('challenge').innerHTML = 'Now <b>' + describeInterval(round) + '</b>';
}

function startMove(now) {
  state = 'move';
  moveStart = now;
  candidate = null;
}

function updateMove(now, midi) {
  const remaining = MOVE_TIME_MS - (now - moveStart);
  setBar('Time', remaining / MOVE_TIME_MS, Math.ceil(Math.max(0, remaining) / 1000) + 's', '');
  if (remaining <= 0) {
    giveUp("Time's up");
    return;
  }

  const semitone = midi === null ? null : Math.round(midi);
  if (semitone === null || semitone === round.start) {
    candidate = null;
    return;
  }
  if (!candidate || candidate.semitone !== semitone) {
    candidate = { semitone, since: now, samples: [] };
  }
  candidate.samples.push(midi);
  if (now - candidate.since >= SETTLE_MS) evaluate(candidate);
}

// ── Outcomes ───────────────────────────────────────────────────────────────
function evaluate({ semitone, samples }) {
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const target = round.targetEntry.label;
  if (semitone === round.target) {
    // Rounding to the target keeps the deviation within 50 cents, so it always grades
    const cents = Math.round((mean - round.target) * 100);
    const result = grade(cents);
    finishRound(result.label, result.pts, result.cls, formatCents(cents) + ' on ' + target);
    drawNotes([...startNotes(), { entry: round.targetEntry, color: COLOR_TARGET }]);
    return;
  }
  finishRound('Wrong', 0, 'wrong', 'Played ' + midiLabel(semitone) + ', expected ' + target);
  drawNotes([
    ...startNotes(),
    { entry: noteEntry(semitone), color: COLOR_WRONG },
    { entry: round.targetEntry, color: COLOR_TARGET },
  ]);
}

function giveUp(label) {
  finishRound(label, 0, 'timeout', 'The target was ' + round.targetEntry.label);
  drawNotes([...startNotes(), { entry: round.targetEntry, color: COLOR_TARGET }]);
}

function finishRound(label, pts, cls, detail) {
  state = 'feedback';
  revealed = true;
  totalScore += pts;
  roundResults.push(label);
  $('score').textContent = totalScore;
  $('feedback').textContent = label;
  $('feedback').className = cls;
  $('cents-result').textContent = detail;
  $('skip-btn').disabled = true;
  setBar('', 0, '', 'hold');
  setTimeout(() => {
    $('feedback').textContent = 'Get ready…';
    $('feedback').className = 'ready';
    $('cents-result').textContent = '';
    setTimeout(nextRound, 1500);
  }, 2000);
}

// ── Game flow ──────────────────────────────────────────────────────────────
function nextRound() {
  roundIndex++;
  if (roundIndex > TOTAL_ROUNDS) {
    endGame();
    return;
  }
  round = pickRound({ mode: choices.mode, level: LEVELS[choices.difficulty], previous: round });
  revealed = false;
  if (round.start === null) {
    startMove(performance.now());
    $('challenge').innerHTML = 'Play <b>' + round.targetEntry.label + '</b>';
  } else {
    state = 'hold';
    holdStart = null;
    $('challenge').innerHTML = 'From <b>' + round.startEntry.label + '</b>, go <b>' + describeInterval(round) + '</b>';
  }

  $('round-num').textContent = roundIndex;
  refreshNoteHint();
  $('feedback').textContent = '';
  $('feedback').className = '';
  $('cents-result').textContent = '';
  $('skip-btn').disabled = false;
  drawChallenge();
}

function endGame() {
  state = 'done';
  stopAudio();
  show('results-screen');

  const capitalize = word => word.charAt(0).toUpperCase() + word.slice(1);
  $('difficulty-label').textContent = capitalize(choices.mode) + ' · ' + capitalize(choices.difficulty);
  $('final-score').textContent = totalScore;
  $('final-label').textContent = 'points out of ' + TOTAL_ROUNDS * 100;

  const counts = new Map();
  roundResults.forEach(label => counts.set(label, (counts.get(label) || 0) + 1));
  $('breakdown').innerHTML = [...counts]
    .map(([label, n]) => `<b>${n}</b> ${label}`)
    .join(' &nbsp;·&nbsp; ');
}

function stopAudio() {
  cancelAnimationFrame(animFrame);
  capture = null;
  if (mic) { mic.close(); mic = null; }
}

function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
}

async function startGame() {
  $('error-msg').textContent = '';
  stopAudio();
  try {
    mic = await openMic();
  } catch (e) {
    show('idle-screen');
    $('error-msg').textContent = 'Microphone access denied or unavailable.';
    return;
  }
  showTarget = choices.mode === 'notes' || $('show-target').checked;
  roundIndex = 0;
  totalScore = 0;
  roundResults = [];
  trace      = [];
  detections = [];
  round      = null;
  $('score').textContent = 0;
  $('game-screen').classList.toggle('playground', choices.mode === 'playground');
  show('game-screen');
  // Small delay so the stave and canvas containers have layout
  setTimeout(() => {
    if (choices.mode === 'playground') startPlayground();
    else nextRound();
    frame();
  }, 80);
}

// ── Settings (kept in the URL) ─────────────────────────────────────────────
/** Hint under the stave: how the shown note sounds, or which transposition the playground uses. */
function refreshNoteHint() {
  if (!transpose) {
    $('note-hint').textContent = 'Concert pitch';
    return;
  }
  if (!round) {
    $('note-hint').textContent = 'Written for ' + $('transpose-select').selectedOptions[0].textContent;
    return;
  }
  const shown = round.startEntry || round.targetEntry;
  $('note-hint').textContent = shown.label + ' written  ·  sounds ' + midiLabel(shown.midi - transpose);
}

function setTranspose(value) {
  transpose = value;
  $('transpose-select').value = value;
  syncUrl();
  refreshNoteHint();
}

function setTempo(value) {
  tempo = Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(value)));
  if (state === 'playground') gridStart = performance.now();  // the metronome restarts at the new tempo
  $('tempo-display').textContent = tempo;
  syncUrl();
}

/** Writes the settings into the page URL, as the metronome page does, without adding history entries. */
function syncUrl() {
  const params = new URLSearchParams(window.location.search);
  params.set(URL_PARAMS.transpose, transpose);
  params.set(URL_PARAMS.tempo, tempo);
  window.history.replaceState(null, '', window.location.pathname + '?' + params + window.location.hash);
}

/** Transposition from the URL, or the default when it is missing or not one of the options. */
function urlTranspose() {
  const value = new URLSearchParams(window.location.search).get(URL_PARAMS.transpose);
  const known = [...$('transpose-select').options].some(o => o.value === value);
  return known ? Number(value) : DEFAULT_TRANSPOSE;
}

/** Tempo from the URL, or the default when it is missing or out of range. */
function urlTempo() {
  const value = Number(new URLSearchParams(window.location.search).get(URL_PARAMS.tempo));
  return value >= MIN_TEMPO && value <= MAX_TEMPO ? value : DEFAULT_TEMPO;
}

// Inline tempo edit, as on the metronome page
const tempoDisplay = $('tempo-display');
tempoDisplay.addEventListener('click', () => {
  tempoDisplay.contentEditable = 'true';
  tempoDisplay.focus();
  const range = document.createRange();
  range.selectNodeContents(tempoDisplay);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
});
tempoDisplay.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); tempoDisplay.blur(); }
  if (e.key === 'Escape') { tempoDisplay.textContent = tempo; tempoDisplay.blur(); }
  const controlKeys = ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter', 'Escape'];
  if (!/^\d$/.test(e.key) && !controlKeys.includes(e.key)) e.preventDefault();
});
tempoDisplay.addEventListener('blur', () => {
  tempoDisplay.contentEditable = 'false';
  const value = parseInt(tempoDisplay.textContent, 10);
  if (Number.isNaN(value)) tempoDisplay.textContent = tempo;
  else setTempo(value);
});

// Tap tempo, as on the metronome page: the average gap between recent taps
$('tap-btn').addEventListener('click', () => {
  const now = performance.now();
  tapTimes = [...tapTimes.filter(t => now - t < TAP_WINDOW_MS), now];
  if (tapTimes.length < 2) return;
  setTempo(60000 * (tapTimes.length - 1) / (now - tapTimes[0]));
});

$('transpose-select').addEventListener('change', e => setTranspose(Number(e.target.value)));
// Read both before setting either: each setter rewrites the URL with the current values
const [initialTranspose, initialTempo] = [urlTranspose(), urlTempo()];
setTranspose(initialTranspose);
setTempo(initialTempo);

// ── Wire up ────────────────────────────────────────────────────────────────
document.querySelectorAll('.choice-row').forEach(row => {
  row.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      row.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      choices[row.dataset.choice] = btn.dataset.value;
      $('show-target-row').classList.toggle('hidden', choices.mode !== 'intervals');
      $('difficulty-row').classList.toggle('hidden', choices.mode === 'playground');
    });
  });
});
$('skip-btn').addEventListener('click', () => {
  if (state === 'hold' || state === 'move') giveUp('Skipped');
});
function stopPlayground() {
  stopAudio();
  state = 'idle';
  show('idle-screen');
}
$('stop-btn').addEventListener('click', stopPlayground);
$('save-capture-btn').addEventListener('click', () => {
  saveCapture();
  stopPlayground();
});
$('save-capture-btn').classList.toggle('hidden', !debugMode);
$('start-btn').addEventListener('click', startGame);
$('restart-btn').addEventListener('click', startGame);
