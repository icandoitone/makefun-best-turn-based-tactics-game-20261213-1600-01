// Lantern Grid — Tidebound Tactics: hand-in program.
// Copies the static game and its screenshots to the output directory and
// writes dossier.json with the kit library, exactly as the rules require.
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

for (const part of ['game', 'screenshots']) {
  if (!existsSync(join(repoRoot, part))) {
    throw new Error(`Lantern Grid hand-in is missing ${part}/ next to main.ts`);
  }
}
mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });

const dossier = buildDossier(repoRoot, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
const shotNames = readdirSync(join(repoRoot, 'screenshots')).sort();
console.log(`Lantern Grid handed in: game/, screenshots/ (${shotNames.join(', ')})`);
console.log(`dossier.json (${dossier.length} bytes) -> ${outputDir}`);
