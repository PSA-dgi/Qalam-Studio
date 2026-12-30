/**
 * Dev-time utility: builds src/data/names.txt from UnicodeData.txt for every
 * codepoint in the script catalog. Usage:
 *   npx tsx scripts/generate-names.ts /path/to/UnicodeData.txt
 */
import { readFileSync, writeFileSync } from "node:fs";
import { SETS } from "../src/data/sets";
import { hex } from "../src/lib/unicode";

const ucdPath = process.argv[2];
if (!ucdPath) {
  console.error("Usage: npx tsx scripts/generate-names.ts /path/to/UnicodeData.txt");
  process.exit(1);
}
const ucd = readFileSync(ucdPath, "utf8").split("\n");
const nameByCp = new Map<number, string>();
for (const line of ucd) {
  if (!line) continue;
  const fields = line.split(";");
  const cp = parseInt(fields[0], 16);
  const name = fields[1];
  const category = fields[2];
  if (!name || name.startsWith("<") || category === "Cn") continue;
  nameByCp.set(cp, name);
}
const cps = new Set<number>();
for (const set of SETS) for (const cp of set.cps) cps.add(cp);
for (const cp of [0x20, 0x00a0, 0x200c, 0x200d, 0x2014, 0x00ab, 0x00bb, 0x060c, 0x061b, 0x061f]) cps.add(cp);
const out: string[] = [];
for (const cp of [...cps].sort((a, b) => a - b)) {
  const name = nameByCp.get(cp);
  if (name) out.push(`${hex(cp)}\t${name}`);
}
writeFileSync("src/data/names.txt", out.join("\n") + "\n");
console.log(`names: ${out.length} of ${cps.size} catalog codepoints; ${(out.join("\n").length / 1024).toFixed(1)} KB`);
