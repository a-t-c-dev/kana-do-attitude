// Per-character miss tracking, kept in localStorage so it survives reloads.
// Keyed by the kana shown in a cell ("ね", "きょ", "って", "ー").

export interface CharStat {
  romaji: string // canonical answer, for display
  seen: number // words completed containing this character
  wrong: number // times it was answered wrongly or revealed (at most once per word)
}

export type Stats = Record<string, CharStat>

export interface CellResult {
  text: string
  romaji: string
  missed: boolean
}

const KEY = 'kana-do-attitude:stats:v1'

export function loadStats(): Stats {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Stats) : {}
  } catch {
    return {}
  }
}

function saveStats(stats: Stats) {
  try {
    localStorage.setItem(KEY, JSON.stringify(stats))
  } catch {
    // Storage unavailable (private mode etc.): stats just won't persist.
  }
}

export function recordWord(stats: Stats, results: CellResult[]): Stats {
  const next = { ...stats }
  for (const r of results) {
    // The long-vowel mark's answer depends on the word, so don't store one.
    const romaji = r.text === 'ー' ? 'long vowel' : r.romaji
    const prev = next[r.text] ?? { romaji, seen: 0, wrong: 0 }
    next[r.text] = { romaji, seen: prev.seen + 1, wrong: prev.wrong + (r.missed ? 1 : 0) }
  }
  saveStats(next)
  return next
}

export function clearStats(): Stats {
  saveStats({})
  return {}
}

/** Characters missed at least once, worst first. */
export function mostMissed(stats: Stats, limit = 10) {
  return Object.entries(stats)
    .filter(([, s]) => s.wrong > 0)
    .sort(([, a], [, b]) => b.wrong - a.wrong || b.wrong / b.seen - a.wrong / a.seen)
    .slice(0, limit)
    .map(([text, s]) => ({ text, ...s }))
}
