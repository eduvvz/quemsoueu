import * as fs from 'fs';
import * as path from 'path';
import { SOUND_SPECS, encodeWav, synthesize } from './sound-synth';

const outDir = path.join(__dirname, '..', 'assets', 'sounds');
fs.mkdirSync(outDir, { recursive: true });

for (const [name, segments] of Object.entries(SOUND_SPECS)) {
  const wav = encodeWav(synthesize(segments));
  fs.writeFileSync(path.join(outDir, `${name}.wav`), wav);
  console.log(`${name}.wav (${wav.length} bytes)`);
}
