import namesRaw from "../data/names.txt?raw";
import { unicodeNameFallback } from "./unicode";

let cache: Map<number, string> | null = null;

function load(): Map<number, string> {
  if (cache) return cache;
  const map = new Map<number, string>();
  for (const line of namesRaw.split("\n")) {
    if (!line) continue;
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    map.set(parseInt(line.slice(0, tab), 16), line.slice(tab + 1).trim());
  }
  cache = map;
  return map;
}

/** Official Unicode name when available; algorithmic fallback for ideographs/Hangul. */
export function charName(cp: number): string {
  return load().get(cp) ?? unicodeNameFallback(cp);
}

export function shortName(cp: number): string {
  const name = charName(cp);
  return name.length > 46 ? `${name.slice(0, 43)}…` : name;
}
