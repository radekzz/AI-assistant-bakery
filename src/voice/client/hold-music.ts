/**
 * Quiet "elevator" hold music played while the AI receptionist is thinking: warm electric-piano (Rhodes-like)
 * chords with a soft bass and light tremolo, generated with Web Audio (no audio asset, no licensing).
 *
 * - startHoldMusic(): starts the looping progression (Em7 - Dm7 - Cmaj7 - Bm7b5) with a short fade-in; returns
 *   stop(), which fades out and releases the AudioContext. Safe to call stop() twice; a no-op stop() is returned
 *   when Web Audio is unavailable.
 *
 * Notes: the electric piano is FM synthesis (a sine carrier modulated at 2x its frequency, decaying modulation
 * depth). The 5 Hz tremolo is one multiplicative gain stage on the shared bus (gain 1 - d, LFO depth d), so it
 * never pushes a note's envelope below zero and notes decay cleanly without clicks. The context is resumed
 * explicitly because it is created after the click (Safari may start it suspended). Notes are scheduled 1.5 s
 * ahead, so the loop keeps time even when timers are throttled in a background tab. The volume matches the
 * approved sample (0.12) so the following reply stays clear.
 */
'use client';

const CHORDS = [
  [64, 67, 71, 74],
  [62, 65, 69, 72],
  [60, 64, 67, 71],
  [59, 62, 65, 69],
];
const STEP_SECONDS = 0.6;
const STEPS_PER_CHORD = 4;
const VOLUME = 0.12;
const FADE_IN_SECONDS = 0.4;
const FADE_OUT_SECONDS = 0.3;
const LOOKAHEAD_SECONDS = 1.5;
const TREMOLO_HZ = 5;
const TREMOLO_DEPTH = 0.25;

const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function startHoldMusic(): () => void {
  let context: AudioContext;
  try {
    context = new AudioContext();
  } catch {
    return () => undefined;
  }
  void context.resume().catch(() => undefined);
  const master = context.createGain();
  master.gain.setValueAtTime(0, context.currentTime);
  master.gain.linearRampToValueAtTime(VOLUME, context.currentTime + FADE_IN_SECONDS);
  master.connect(context.destination);

  const tremoloBus = context.createGain();
  tremoloBus.gain.value = 1 - TREMOLO_DEPTH;
  const tremolo = context.createOscillator();
  const tremoloDepth = context.createGain();
  tremolo.frequency.value = TREMOLO_HZ;
  tremoloDepth.gain.value = TREMOLO_DEPTH;
  tremolo.connect(tremoloDepth).connect(tremoloBus.gain);
  tremoloBus.connect(master);
  tremolo.start();

  function bass(midi: number, at: number, length: number) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency(midi);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(0.5, at + 0.02);
    envelope.gain.exponentialRampToValueAtTime(0.001, at + length);
    oscillator.connect(envelope).connect(master);
    oscillator.start(at);
    oscillator.stop(at + length + 0.05);
  }

  function electricPiano(midi: number, at: number, length: number, level: number) {
    const hz = frequency(midi);
    const carrier = context.createOscillator();
    const modulator = context.createOscillator();
    const modulationDepth = context.createGain();
    const envelope = context.createGain();
    carrier.type = 'sine';
    carrier.frequency.value = hz;
    modulator.frequency.value = hz * 2;
    modulationDepth.gain.setValueAtTime(hz * 1.5, at);
    modulationDepth.gain.exponentialRampToValueAtTime(1, at + 0.4);
    modulator.connect(modulationDepth).connect(carrier.frequency);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(level, at + 0.01);
    envelope.gain.exponentialRampToValueAtTime(0.001, at + length);
    carrier.connect(envelope).connect(tremoloBus);
    for (const node of [carrier, modulator]) {
      node.start(at);
      node.stop(at + length + 0.05);
    }
  }

  let step = 0;
  let nextAt = context.currentTime + 0.05;
  function schedule() {
    while (nextAt < context.currentTime + LOOKAHEAD_SECONDS) {
      const chord = CHORDS[Math.floor(step / STEPS_PER_CHORD) % CHORDS.length];
      const position = step % STEPS_PER_CHORD;
      if (position === 0 || position === 2) for (const note of chord) electricPiano(note, nextAt, 1.2, 0.12);
      if (position === 0) bass(chord[0] - 24, nextAt, 2.2);
      if (position === 3) electricPiano(chord[3] + 12, nextAt, 0.6, 0.1);
      step += 1;
      nextAt += STEP_SECONDS;
    }
  }
  schedule();
  const timer = setInterval(schedule, 150);

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0, now + FADE_OUT_SECONDS);
    setTimeout(() => void context.close().catch(() => undefined), (FADE_OUT_SECONDS + 0.1) * 1000);
  };
}
