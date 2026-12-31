/**
 * Finds the tempo and beat positions of a song, so cuts can land on the beat.
 * A light-weight onset/autocorrelation approach: good for songs with a clear rhythm.
 */
const HOP = 512;
const MIN_BPM = 70;
const MAX_BPM = 180;
const ANALYSE_SECONDS = 240;

export async function decodeAudio(arrayBuffer) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const context = new AudioCtx();
  try {
    return await context.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    context.close?.();
  }
}

function monoSamples(buffer) {
  const length = Math.min(buffer.length, Math.floor(buffer.sampleRate * ANALYSE_SECONDS));
  const mono = new Float32Array(length);
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i += 1) mono[i] += data[i] / buffer.numberOfChannels;
  }
  return mono;
}

/**
 * @returns {{ bpm: number, period: number, beats: number[], strength: number[], duration: number, confident: boolean }}
 */
export function findBeats(buffer) {
  const { sampleRate, duration } = buffer;
  const samples = monoSamples(buffer);
  const hopSeconds = HOP / sampleRate;
  const frames = Math.floor(samples.length / HOP);
  const energy = new Float32Array(frames);
  for (let f = 0; f < frames; f += 1) {
    let sum = 0;
    const start = f * HOP;
    for (let i = 0; i < HOP; i += 1) sum += samples[start + i] * samples[start + i];
    energy[f] = Math.sqrt(sum / HOP);
  }
  // Onset strength: rises in (log) energy.
  const onset = new Float32Array(frames);
  for (let f = 1; f < frames; f += 1) onset[f] = Math.max(0, Math.log1p(energy[f] * 100) - Math.log1p(energy[f - 1] * 100));
  const mean = onset.reduce((a, b) => a + b, 0) / Math.max(frames, 1);
  for (let f = 0; f < frames; f += 1) onset[f] = Math.max(0, onset[f] - mean);

  // Tempo by autocorrelation, gently preferring ~120 BPM.
  const minLag = Math.floor(60 / MAX_BPM / hopSeconds);
  const maxLag = Math.ceil(60 / MIN_BPM / hopSeconds);
  let bestLag = 0;
  let bestScore = 0;
  const scores = [];
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let sum = 0;
    for (let f = lag; f < frames; f += 1) sum += onset[f] * onset[f - lag];
    const bpm = 60 / (lag * hopSeconds);
    const weight = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    const score = sum * weight;
    scores.push(score);
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  const averageScore = scores.reduce((a, b) => a + b, 0) / Math.max(scores.length, 1);
  const confident = bestLag > 0 && bestScore > averageScore * 1.6;
  if (!confident) {
    const period = 0.6;
    return { bpm: 100, period, beats: grid(0, period, duration), strength: [], duration, confident: false };
  }
  // Parabolic refinement of the lag.
  const i = bestLag - minLag;
  const [a, b, c] = [scores[i - 1] || 0, scores[i], scores[i + 1] || 0];
  const shift = a - 2 * b + c ? (0.5 * (a - c)) / (a - 2 * b + c) : 0;
  const period = (bestLag + Math.max(-0.5, Math.min(0.5, shift))) * hopSeconds;

  // Phase: where the beat grid catches the most onsets.
  const periodFrames = period / hopSeconds;
  let bestPhase = 0;
  let bestPhaseScore = -1;
  for (let phase = 0; phase < periodFrames; phase += 1) {
    let sum = 0;
    for (let f = phase; f < frames; f += periodFrames) sum += onset[Math.round(f)] || 0;
    if (sum > bestPhaseScore) {
      bestPhaseScore = sum;
      bestPhase = phase;
    }
  }
  const beats = grid(bestPhase * hopSeconds, period, duration);

  // Loudness around each beat (0–1), for "punch" accents on the big moments.
  const loudness = beats.map((time) => {
    const from = Math.max(0, Math.floor((time - period / 2) / hopSeconds));
    const to = Math.min(frames, Math.ceil((time + period / 2) / hopSeconds));
    let sum = 0;
    for (let f = from; f < to; f += 1) sum += energy[f];
    return to > from ? sum / (to - from) : 0;
  });
  const sorted = [...loudness].sort((x, y) => x - y);
  const low = sorted[Math.floor(sorted.length * 0.1)] || 0;
  const high = sorted[Math.floor(sorted.length * 0.95)] || 1;
  const strength = loudness.map((value) => Math.max(0, Math.min(1, (value - low) / (high - low || 1))));

  return { bpm: Math.round(60 / period), period, beats, strength, duration, confident: true };
}

function grid(start, period, duration) {
  const beats = [];
  for (let t = start; t < duration; t += period) beats.push(t);
  return beats;
}
