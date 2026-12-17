// Síntese pura dos sons do jogo (sem APIs de Node, para ser testável).

export type ToneSegment = {
  startHz: number;
  endHz: number;
  durationMs: number;
  wave: 'sine' | 'square' | 'triangle';
  gain: number;
  // Decaimento exponencial (constante de tempo em ms): dá ataque e "sino".
  decayMs?: number;
};

export const SAMPLE_RATE = 44100;
const FADE_MS = 5;

function waveValue(wave: ToneSegment['wave'], phase: number): number {
  const s = Math.sin(phase);
  if (wave === 'sine') return s;
  if (wave === 'square') return Math.sign(s);
  return (2 / Math.PI) * Math.asin(s);
}

export function synthesize(segments: ToneSegment[]): Float32Array {
  const lengths = segments.map((s) =>
    Math.round((s.durationMs / 1000) * SAMPLE_RATE),
  );
  const out = new Float32Array(lengths.reduce((a, b) => a + b, 0));
  const fadeSamples = Math.round((FADE_MS / 1000) * SAMPLE_RATE);
  let offset = 0;
  segments.forEach((seg, idx) => {
    const n = lengths[idx];
    const ratio = seg.endHz / seg.startHz;
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const freq = seg.startHz * Math.pow(ratio, n > 1 ? i / (n - 1) : 0);
      const fadeIn = Math.min(1, i / fadeSamples);
      const fadeOut = Math.min(1, (n - 1 - i) / fadeSamples);
      const decay = seg.decayMs
        ? Math.exp((-(i / SAMPLE_RATE) * 1000) / seg.decayMs)
        : 1;
      const env = Math.min(fadeIn, fadeOut) * decay;
      const v = waveValue(seg.wave, phase) * seg.gain * env;
      out[offset + i] = Math.max(-1, Math.min(1, v));
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    }
    offset += n;
  });
  return out;
}

export function encodeWav(
  samples: Float32Array,
  sampleRate: number = SAMPLE_RATE,
): Uint8Array {
  const dataSize = samples.length * 2;
  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(v * 32767), true);
  }
  return bytes;
}

export const SOUND_SPECS: Record<
  'correct' | 'pass' | 'tick' | 'tick-urgent' | 'countdown' | 'end',
  ToneSegment[]
> = {
  // Arpejo maior Dó-Mi-Sol (notas separadas, a última ressoa): "plim-plim-PLIM!".
  correct: [
    {
      startHz: 1047,
      endHz: 1047,
      durationMs: 65,
      wave: 'triangle',
      gain: 0.55,
      decayMs: 90,
    },
    {
      startHz: 1319,
      endHz: 1319,
      durationMs: 65,
      wave: 'triangle',
      gain: 0.55,
      decayMs: 90,
    },
    {
      startHz: 1568,
      endHz: 1568,
      durationMs: 320,
      wave: 'triangle',
      gain: 0.6,
      decayMs: 120,
    },
  ],
  pass: [
    { startHz: 330, endHz: 180, durationMs: 220, wave: 'triangle', gain: 0.55 },
  ],
  tick: [
    { startHz: 1000, endHz: 1000, durationMs: 35, wave: 'square', gain: 0.25 },
  ],
  'tick-urgent': [
    { startHz: 1400, endHz: 1400, durationMs: 45, wave: 'square', gain: 0.35 },
  ],
  countdown: [
    { startHz: 520, endHz: 520, durationMs: 120, wave: 'sine', gain: 0.5 },
  ],
  end: [
    { startHz: 220, endHz: 220, durationMs: 450, wave: 'square', gain: 0.45 },
  ],
};
