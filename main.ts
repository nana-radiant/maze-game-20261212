/**
 * Gilded Labyrinth — Entry Hand-In Program
 *
 * Gilded Labyrinth is a self-contained browser maze game featuring procedurally
 * generated labyrinths, fog-of-war minimap exploration, key-and-gate puzzles,
 * collectible gems, smooth keyboard + click-to-walk BFS navigation, and
 * synthesized WebAudio sound effects.
 *
 * How to play:
 *   Open `game/index.html` directly in any desktop browser (works over file://
 *   or any static web server, with zero external dependencies).
 *
 * How to run this hand-in script locally:
 *   MAKEFUN_OUTPUT_DIR=out node main.ts
 *
 * What this script does:
 *   1. Verifies that `game/index.html` exists beside this file.
 *   2. Copies `game/` and `screenshots/` from beside this file into the output
 *      directory (`process.env.MAKEFUN_OUTPUT_DIR ?? '/output'`).
 *   3. Runs `buildDossier` from `./vendor/makefun-game.ts` against the output
 *      directory with the bounty's exact caps.
 *   4. Writes the canonical `dossier.json` and prints a concise summary to
 *      stdout, or prints a clear refusal message to stderr with exit code 1.
 */

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, readGameTree, type DossierCaps } from './vendor/makefun-game.ts';

/** Caps enforced by the bounty gate and mirrored when generating dossier.json. */
const DOSSIER_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: {
    max: 4,
    max_bytes: 262144,
  },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Directories bundled from beside main.ts into the output directory. */
const BUNDLED_DIRS = ['game', 'screenshots'] as const;

/**
 * Copies a single entry subdirectory (such as `game` or `screenshots`) from the
 * entry root into the output root. Existing target directories are replaced so
 * stale files never leak into the dossier. If source and destination resolve to
 * the same path, the copy is skipped safely.
 */
function syncSubdir(entryRoot: string, outputRoot: string, name: string): boolean {
  const src = resolve(entryRoot, name);
  const dst = resolve(outputRoot, name);

  if (!existsSync(src)) {
    return false;
  }

  if (src === dst) {
    return true;
  }

  const stat = lstatSync(src);
  if (!stat.isDirectory()) {
    return false;
  }

  rmSync(dst, { recursive: true, force: true });
  cpSync(src, dst, { recursive: true, force: true, verbatimSymlinks: true });
  return true;
}

/**
 * Formats a clear, human-readable refusal message when `buildDossier` rejects
 * the staged output directory.
 */
function formatRefusal(err: DossierError): string {
  const lines = [
    'Refused to write dossier.json (DossierError):',
    `  Reason: ${err.message}`,
  ];
  if (err.limit !== null) {
    lines.push(`  Exceeded cap: ${err.limit}`);
  }
  lines.push('  Check game/ and screenshots/ and rerun the hand-in script.');
  return `${lines.join('\n')}\n`;
}

/**
 * Verifies that `game/index.html` exists as a regular file before staging.
 */
function hasIndexHtml(entryRoot: string): boolean {
  const indexPath = join(entryRoot, 'game', 'index.html');
  if (!existsSync(indexPath)) {
    return false;
  }
  try {
    return lstatSync(indexPath).isFile();
  } catch {
    return false;
  }
}

/**
 * Lists staged screenshot files in code-unit name order with their byte sizes.
 */
function listScreenshots(outputRoot: string): Array<{ name: string; bytes: number }> {
  const shotsDir = join(outputRoot, 'screenshots');
  return readdirSync(shotsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((name) => ({ name, bytes: lstatSync(join(shotsDir, name)).size }));
}

/**
 * Main entry point: verifies `game/index.html`, stages `game/` and
 * `screenshots/` into the output directory, builds the canonical dossier JSON,
 * and writes `dossier.json`.
 */
function main(): void {
  const entryRoot = dirname(fileURLToPath(import.meta.url));
  const rawOutputDir = process.env.MAKEFUN_OUTPUT_DIR;
  const outputRoot = resolve(rawOutputDir && rawOutputDir.trim() !== '' ? rawOutputDir : '/output');

  if (!hasIndexHtml(entryRoot)) {
    process.stderr.write(
      `Refused to stage hand-in: missing required file ${join(entryRoot, 'game', 'index.html')}.\n` +
        'Ensure game/index.html exists beside main.ts before running.\n',
    );
    process.exitCode = 1;
    return;
  }

  mkdirSync(outputRoot, { recursive: true });

  for (const dirName of BUNDLED_DIRS) {
    syncSubdir(entryRoot, outputRoot, dirName);
  }

  try {
    const dossierBytes = buildDossier(outputRoot, DOSSIER_CAPS);
    const dossierPath = join(outputRoot, 'dossier.json');
    writeFileSync(dossierPath, dossierBytes);

    const gameTree = readGameTree(join(outputRoot, 'game'), DOSSIER_CAPS);
    const screenshots = listScreenshots(outputRoot);
    const shotLines = screenshots.map((s) => `    - ${s.name}: ${s.bytes} bytes`);

    const summary = [
      'Gilded Labyrinth hand-in complete.',
      `  Output dir: ${outputRoot}`,
      `  Game files: ${gameTree.files.length} (${gameTree.totalBytes} bytes)`,
      `  Screenshots (${screenshots.length}):`,
      ...shotLines,
      `  dossier.json: ${dossierBytes.byteLength} bytes`,
    ].join('\n');
    process.stdout.write(`${summary}\n`);
  } catch (err: unknown) {
    if (err instanceof DossierError) {
      process.stderr.write(formatRefusal(err));
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

main();
