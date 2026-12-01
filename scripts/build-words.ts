// Builds public/words.json from JMdict, the free Japanese–English dictionary.
//
//   npm run words            # uses the cached download if present
//   npm run words -- --fresh # re-download JMdict first
//
// JMdict © Electronic Dictionary Research and Development Group (EDRDG),
// licensed CC BY-SA 4.0: https://www.edrdg.org/edrdg/licence.html
// The generated words.json is a derivative work under the same licence.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { tokenize } from '../src/kana.ts'

const SOURCE_URL = 'http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = join(ROOT, 'scripts', '.cache', 'JMdict_e.gz')
const OUT = join(ROOT, 'public', 'words.json')

const MIN_CELLS = 2
const MAX_CELLS = 8
const MAX_MEANING = 60

// JMdict's "common word" markers on a reading.
const COMMON = /\b(news1|ichi1|spec1|spec2|gai1)\b/
// Readings flagged irregular, outdated, rare or search-only.
const SKIP_READING = /&(ik|ok|rk|sk);/

async function loadXml(): Promise<string> {
  if (process.argv.includes('--fresh') || !existsSync(CACHE)) {
    console.log(`Downloading ${SOURCE_URL} ...`)
    const res = await fetch(SOURCE_URL)
    if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`)
    mkdirSync(dirname(CACHE), { recursive: true })
    writeFileSync(CACHE, Buffer.from(await res.arrayBuffer()))
  }
  return gunzipSync(readFileSync(CACHE)).toString('utf8')
}

const all = (block: string, tag: string) =>
  [...block.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1])

const decode = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** Frequency band: nf01 (top 500 words in a newspaper corpus) … nf48. Lower is more common. */
function band(pri: string[]): number {
  const nf = pri.map((p) => /^nf(\d\d)$/.exec(p)?.[1]).find(Boolean)
  if (nf) return Number(nf)
  return 49 // common, but not ranked
}

type Script = 'h' | 'k'
const scriptOf = (kana: string): Script | null => {
  const hira = /[ぁ-ゟ]/.test(kana)
  const kata = /[ァ-ヺ]/.test(kana)
  if (hira && !kata) return 'h'
  if (kata && !hira) return 'k'
  return null
}

const xml = await loadXml()
const entries = xml.split('<entry>').slice(1)
const byKana = new Map<string, [string, string, number, Script]>()

for (const entry of entries) {
  const readings = all(entry, 'r_ele')
  const reading = readings.find((r) => {
    const pri = all(r, 're_pri').join(' ')
    const inf = all(r, 're_inf').join(' ')
    return COMMON.test(pri) && !SKIP_READING.test(inf)
  })
  if (!reading) continue

  const kana = all(reading, 'reb')[0]
  const script = scriptOf(kana)
  if (!script) continue

  const cells = tokenize(kana)
  if (cells.length < MIN_CELLS || cells.length > MAX_CELLS) continue
  if (!cells.every((c) => /^[a-z-]+$/.test(c.answers[0]))) continue // contains kana we can't drill

  const sense = all(entry, 'sense')[0] ?? ''
  const glosses = all(sense, 'gloss')
    .map(decode)
    .map((g) => g.replace(/\s*\([^)]*\)/g, '').trim() || g) // drop "(esp. ...)" notes
    .filter(Boolean)
  if (!glosses.length) continue
  let meaning = ''
  for (const g of glosses) {
    const next = meaning ? `${meaning}; ${g}` : g
    if (next.length > MAX_MEANING && meaning) break
    meaning = next
  }

  const pri = all(reading, 're_pri').map((p) => p.trim())
  // Homophones are common (こうせい has dozens): keep the most frequent one.
  const existing = byKana.get(kana)
  if (existing && existing[2] <= band(pri)) continue
  byKana.set(kana, [kana, meaning, band(pri), script])
}

const words = [...byKana.values()].sort((a, b) => a[2] - b[2] || a[0].localeCompare(b[0], 'ja'))
const counts = { h: 0, k: 0 }
for (const w of words) counts[w[3]]++

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(
  OUT,
  JSON.stringify({
    source: 'JMdict (EDRDG), CC BY-SA 4.0',
    generated: new Date().toISOString().slice(0, 10),
    // Each word: [kana, meaning, frequency band (1 = most common, 49 = common but unranked), script]
    words,
  }),
)

console.log(
  `Wrote ${words.length} words (${counts.h} hiragana, ${counts.k} katakana) from ${entries.length} entries to ${OUT}`,
)
