#!/usr/bin/env python3
"""Regenerate src/data/curated.ts (frequency-ranked Hangul / Hanzi / Kanji starters).

Optional developer tool. It is not needed to build or run Qalam Studio; the
generated data is committed to the repository so the app has no build-time
dependency on this script or on its data source.

Usage:
    pip install wordfreq
    python3 scripts/generate-curated.py
"""
from __future__ import annotations

import pathlib

from wordfreq import top_n_list  # type: ignore

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "data" / "curated.ts"

# (export name, wordfreq language, first codepoint, last codepoint, count)
SETS = [
    ("HANGUL_SYLLABLES", "ko", 0xAC00, 0xD7A3, 360),
    ("HANZI_COMMON", "zh", 0x4E00, 0x9FFF, 420),
    ("KANJI_COMMON", "ja", 0x4E00, 0x9FFF, 420),
]


def ranked_characters(language: str, lo: int, hi: int, count: int) -> str:
    """Characters ordered by their first appearance in a 40,000-word frequency list."""
    order: dict[str, int] = {}
    for rank, word in enumerate(top_n_list(language, 40000)):
        for char in word:
            if lo <= ord(char) <= hi and char not in order:
                order[char] = rank
    return "".join(sorted(order, key=order.__getitem__)[:count])


def main() -> None:
    lines = [
        "// Generated from wordfreq frequency data by scripts/generate-curated.py.",
        "// Ranking = first appearance in the weighted word list; duplicates removed.",
        "// These are curated high-frequency starters, never the full Unicode blocks.",
    ]
    for name, language, lo, hi, count in SETS:
        chars = ranked_characters(language, lo, hi, count)
        lines.append(f'export const {name} = "{chars}";')
        print(f"{name}: {len(chars)} characters")
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
