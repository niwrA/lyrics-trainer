/**
 * Text manipulation and normalization utilities
 */

import type { Normalize } from "../types";

export function compareText(a: string, b: string, mode: Normalize): boolean {
  return normalizeForCompare(a, mode) === normalizeForCompare(b, mode);
}

export function normalizeForCompare(s: string, mode: Normalize): string {
  // Canonical Unicode equivalence applies to answers only; the source stays verbatim.
  const x = (s ?? "").normalize("NFC");
  if (mode === "strict") return x.trim();
  if (mode === "basic") return x.trim().toLowerCase().replace(/\s+/g, " ");
  return x
    .trim()
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Preserve occurrences and explicit separators, including leading/trailing whitespace.
export function splitIntoLines(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").split("\n");
}

// A projection, not a rewrite: each eligible line retains its original source index.
export function lyricOccurrences(lines: readonly string[]): { text: string; sourceIndex: number }[] {
  return lines.flatMap((text, sourceIndex) =>
    typeof text === "string" && text.trim() ? [{ text, sourceIndex }] : []);
}

// A decomposed accent or tilde belongs to its original token. Never rewrite source bytes.
export function tokenizeLyric(line: string): string[] {
  return line.match(/[\p{L}\p{N}\p{M}’'\-]+|[^\p{L}\p{N}\p{M}’'\-]+/gu) ?? [line];
}

export function isWord(s: string): boolean {
  return /^[\p{L}\p{N}\p{M}’'\-]+$/u.test(s) && /[\p{L}\p{N}]/u.test(s);
}

export function buildWordCorpus(lines: string[]): string[] {
  const words = new Map<string, string>();
  for (const line of lines) {
    for (const word of tokenizeLyric(line)) {
      if (isWord(word) && word.normalize("NFC").length >= 2 && !words.has(word.normalize("NFC"))) {
        words.set(word.normalize("NFC"), word);
      }
    }
  }
  return Array.from(words.values());
}

export function commonPrefixLen(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i;
}

export function commonSuffixLen(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

export function similarityScore(a: string, b: string): number {
  const aa = normalizeForCompare(a, "punct");
  const bb = normalizeForCompare(b, "punct");
  if (!aa || !bb) return 0;

  const lenScore =
    1 -
    Math.min(
      1,
      Math.abs(aa.length - bb.length) / Math.max(aa.length, bb.length)
    );
  const pref = commonPrefixLen(aa, bb) / Math.max(aa.length, bb.length);
  const suf = commonSuffixLen(aa, bb) / Math.max(aa.length, bb.length);
  return 0.5 * lenScore + 0.3 * pref + 0.2 * suf;
}
