// Ground to Orbit — make.fun Best Arcade Game entry hand-in script (Node 22 standard library only).
// Copies the static offline game/ and screenshots/ into MAKEFUN_OUTPUT_DIR (or /output inside the grader)
// and generates /output/dossier.json deterministically via vendor/makefun-game.ts.

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

const dossierCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossierBytes = buildDossier(outputDir, dossierCaps);
  writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(formatRefusalReport(outputDir, dossierCaps, err));
  process.exitCode = 1;
}

function collectDossierRefusals(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const fmt = (v: number): string => v.toLocaleString('en-US');
  const isDir = (p: string): boolean => {
    try {
      return lstatSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  const listDir = (p: string, label: string) => {
    try {
      return readdirSync(p, { withFileTypes: true });
    } catch {
      problems.push(`dossier: ${label} cannot be read`);
      return [];
    }
  };

  const gameDir = join(dir, 'game');
  const maxFiles = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPathBytes = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  if (!isDir(gameDir)) {
    problems.push('dossier: game/ is missing or not a directory');
  } else {
    const files: { path: string; bytes: number }[] = [];
    const dirs: string[] = [];
    let count = 0;
    const queue = [''];
    while (queue.length > 0) {
      const rel = queue.pop()!;
      const curDir = rel === '' ? gameDir : join(gameDir, rel);
      for (const entry of listDir(curDir, rel === '' ? 'game/' : `game/${rel}/`)) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const pathLen = Buffer.byteLength(path);
        if (pathLen > maxPathBytes) {
          problems.push(`dossier cap: game/${path} exceeds path limit (${fmt(pathLen)} > ${fmt(maxPathBytes)} bytes)`);
        }
        count++;
        const st = lstatSync(join(gameDir, path));
        if (st.isDirectory()) {
          dirs.push(path);
          queue.push(path);
        } else if (st.isFile()) {
          files.push({ path, bytes: st.size });
        } else {
          problems.push(`dossier: game/${path} is not a regular file or directory`);
        }
      }
    }
    if (count > maxFiles) {
      problems.push(`dossier cap: game/ has ${fmt(count)} entries (max ${fmt(maxFiles)})`);
    }
    const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
    if (totalBytes > maxBytes) {
      problems.push(`dossier cap: game/ totals ${fmt(totalBytes)} bytes (max ${fmt(maxBytes)})`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (dirs.includes('index.html')) {
      problems.push('dossier: game/index.html is a directory');
    } else if (!index) {
      problems.push('dossier: game/index.html is missing');
    } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
      problems.push(`dossier cap: game/index.html is ${fmt(index.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    problems.push('dossier: screenshots/ is missing or not a directory');
  } else {
    const names = listDir(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (names.length === 0) problems.push('dossier: screenshots/ has no images');
    if (names.length > maxShots) problems.push(`dossier cap: screenshots/ has ${fmt(names.length)} files (max ${fmt(maxShots)})`);
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of names) {
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push(`dossier: screenshots/${name} has an invalid filename`);
      }
      const p = join(shotsDir, name);
      const size = lstatSync(p).size;
      if (size > maxShotBytes) {
        problems.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(maxShotBytes)})`);
      }
      const header = Buffer.alloc(8);
      const fd = openSync(p, 'r');
      try {
        readSync(fd, header, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = header.equals(pngSig);
      const isJpg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
      if (!isPng && !isJpg) {
        problems.push(`dossier: screenshots/${name} is neither PNG nor JPEG`);
      }
    }
  }
  return problems;
}

function formatRefusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const found = collectDossierRefusals(dir, caps);
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: buildDossier refused this entry (${found.length} issue${found.length === 1 ? '' : 's'}):`,
    ...found.map((line) => `  ${line}`),
    `(first error: ${err.message})`,
  ].join('\n');
}
