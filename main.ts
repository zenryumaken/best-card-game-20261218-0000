// TIDEBOUND hand-in program: copies game/ and screenshots/ to the output
// directory and writes dossier.json there with the kit's buildDossier.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.

import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || "/output");

// The competition's dossier caps, from the kit rules: 160 KiB of source text,
// at most 4 screenshots of at most 256 KiB, game/ at most 993 entries / 48 MiB.
const CAPS = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

if (outputDir === repoDir) throw new Error("MAKEFUN_OUTPUT_DIR must not be the repo itself");
mkdirSync(outputDir, { recursive: true });
for (const name of ["game", "screenshots"]) {
  rmSync(join(outputDir, name), { recursive: true, force: true });
  cpSync(join(repoDir, name), join(outputDir, name), { recursive: true });
}

// Build the dossier from the output tree itself, so it is byte-for-byte what
// the gate rebuilds from /output.
const dossier = buildDossier(outputDir, CAPS);
writeFileSync(join(outputDir, "dossier.json"), dossier);
console.log(`TIDEBOUND: wrote ${join(outputDir, "dossier.json")} (${dossier.length} bytes)`);
