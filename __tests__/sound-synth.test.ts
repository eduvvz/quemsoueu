import {
  SAMPLE_RATE,
  SOUND_SPECS,
  encodeWav,
  synthesize,
} from '../scripts/sound-synth';

describe('encodeWav', () => {
  it('escreve um cabeçalho WAV PCM 16-bit mono válido', () => {
    const bytes = encodeWav(new Float32Array(441));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const ascii = (o: number) =>
      String.fromCharCode(...Array.from(bytes.slice(o, o + 4)));
    expect(ascii(0)).toBe('RIFF');
    expect(ascii(8)).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(34, true)).toBe(16);
    expect(bytes.length).toBe(44 + 882);
  });

  it('faz clamp das amostras em [-1, 1]', () => {
    const bytes = encodeWav(new Float32Array([2, -2]));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32767);
  });
});

describe('synthesize', () => {
  it('gera um seno com fade nas pontas e pico esperado', () => {
    const out = synthesize([
      { startHz: 440, endHz: 440, durationMs: 100, wave: 'sine', gain: 0.5 },
    ]);
    expect(out.length).toBe(4410);
    expect(Math.abs(out[0])).toBeLessThan(0.01);
    expect(Math.abs(out[out.length - 1])).toBeLessThan(0.01);
    const peak = Math.max(...Array.from(out).map(Math.abs));
    expect(peak).toBeGreaterThan(0.45);
    expect(peak).toBeLessThanOrEqual(0.5);
  });
});

describe('synthesize com decayMs', () => {
  it('decai exponencialmente ao longo do segmento', () => {
    const out = synthesize([
      {
        startHz: 440,
        endHz: 440,
        durationMs: 300,
        wave: 'sine',
        gain: 0.5,
        decayMs: 50,
      },
    ]);
    const peakIn = (a: number, b: number) =>
      Math.max(...Array.from(out.slice(a, b)).map(Math.abs));
    const early = peakIn(441, 1323);
    const late = peakIn(8820, 9702);
    expect(early).toBeGreaterThan(0.3);
    expect(late).toBeLessThan(early * 0.1);
  });
});

describe('SOUND_SPECS', () => {
  it.each(Object.keys(SOUND_SPECS) as (keyof typeof SOUND_SPECS)[])(
    '%s dura menos de 600 ms e não estoura [-1, 1]',
    (key) => {
      const segs = SOUND_SPECS[key];
      expect(segs.reduce((s, x) => s + x.durationMs, 0)).toBeLessThan(600);
      const out = synthesize(segs);
      expect(out.length / SAMPLE_RATE).toBeLessThan(0.6);
      for (const v of Array.from(out)) {
        expect(v).toBeGreaterThanOrEqual(-1);
        expect(v).toBeLessThanOrEqual(1);
      }
    },
  );
});
