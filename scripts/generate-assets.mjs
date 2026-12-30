// Regenera os assets binários (logo e ícones) em public/assets/ a partir do
// base64 guardado em scripts/assets-base64.mjs. Roda via predev/prebuild,
// então Vercel e dev local sempre têm os arquivos antes de buildar/servir.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS_BASE64 } from './assets-base64.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'assets');
mkdirSync(outDir, { recursive: true });
for (const [name, base64] of Object.entries(ASSETS_BASE64)) {
  writeFileSync(join(outDir, name), Buffer.from(base64, 'base64'));
}
