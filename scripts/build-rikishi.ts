// Builds public/rikishi.json: the top three sumo divisions with each ring name's
// reading in hiragana, ready for "Sumo mode".
//
//   npm run rikishi                   # latest banzuke (ranking list) that has been published
//   npm run rikishi -- --basho 202701 # a specific tournament (YYYYMM)
//
// Sources:
//  - Sumo-API (https://sumo-api.com): the banzuke, plus each wrestler's stable and their
//    Japan Sumo Association (JSA) ID. Free to use with a visible credit, which the app shows.
//  - JSA profile pages (https://www.sumo.or.jp): the hiragana reading of each ring name,
//    which Sumo-API doesn't have. Pages are cached in scripts/.cache/jsa/, so each
//    wrestler's page is only fetched once, at a polite pace of one request a second.
//
// Every reading is checked against Sumo-API's English name (ignoring long vowels).
// Wrestlers that don't match are left out and listed so they can be checked by hand.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tokenize } from '../src/kana.ts'

const API = 'https://sumo-api.com/api'
const JSA_PROFILE = (id: number) => `https://www.sumo.or.jp/ResultRikishiData/profile/${id}/`
const DIVISIONS = ['Makuuchi', 'Juryo', 'Makushita'] as const
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = join(ROOT, 'scripts', '.cache', 'jsa')
const OUT = join(ROOT, 'public', 'rikishi.json')
const HEADERS = { 'User-Agent': 'kana-do-attitude word-list builder (personal, non-commercial)' }

interface BanzukeEntry {
  rikishiID: number
  shikonaEn: string
  shikonaJp: string
  rank: string
  rankValue: number
}
interface ApiRikishi {
  id: number
  nskId?: number
  heya?: string
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: HEADERS })
  if (!res.ok) throw new Error(`${url}: ${res.status} ${res.statusText}`)
  return (await res.json()) as T
}

/** The latest tournament (held in odd months) whose Makuuchi banzuke has been published. */
async function latestBasho(): Promise<string> {
  const d = new Date()
  let year = d.getFullYear()
  let month = d.getMonth() + 2 // look one month ahead: banzuke come out ~2 weeks before a basho
  if (month % 2 === 0) month += 1
  for (let tries = 0; tries < 8; tries++) {
    if (month > 12) {
      month -= 12
      year += 1
    }
    const id = `${year}${String(month).padStart(2, '0')}`
    const data = await getJson<{ east?: unknown[] }>(`${API}/basho/${id}/banzuke/Makuuchi`).catch(() => null)
    if (data?.east?.length) return id
    month -= 2
    if (month < 1) {
      month += 12
      year -= 1
    }
  }
  throw new Error('No published banzuke found in the last year')
}

async function jsaReading(nskId: number): Promise<string | null> {
  const file = join(CACHE, `${nskId}.html`)
  let html: string
  if (existsSync(file)) {
    html = readFileSync(file, 'utf8')
  } else {
    await sleep(1000)
    const res = await fetch(JSA_PROFILE(nskId), { headers: HEADERS })
    if (!res.ok) return null
    html = await res.text()
    mkdirSync(CACHE, { recursive: true })
    writeFileSync(file, html)
  }
  // The reading sits under the name as "(ほうしょうりゅう ともかつ)": ring name, then given
  // name. Wrestlers who fight under their family name have only one: "(ぎょうとく )".
  const m = /[(（]([ぁ-ゖー]+)[ 　ぁ-ゖー]*[)）]/.exec(html)
  return m ? m[1] : null
}

const plainRomaji = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // ō → o
    .replace(/[^a-z]/g, '')
    .replace(/m(?=[bmp])/g, 'n') // Hepburn "m" before b/m/p

/** Drop the long vowels that English ring names leave out: houshouryuu → hoshoryu. */
const looseRomaji = (s: string) =>
  plainRomaji(s).replace(/ou/g, 'o').replace(/oo+/g, 'o').replace(/uu+/g, 'u')

const romajiOf = (kana: string) =>
  tokenize(kana)
    .map((c) => c.answers[0])
    .join('')

/**
 * Does the kana reading spell the English name? ほうしょうりゅう → "Hoshoryu" only matches
 * with long vowels dropped on both sides; おうしょううみ → "Oshoumi" only with them
 * dropped on the kana side.
 */
const sameName = (kana: string, en: string) => {
  const r = looseRomaji(romajiOf(kana))
  return r === plainRomaji(en) || r === looseRomaji(en)
}

/** Sumo-API sometimes includes the reading itself: "行徳(ぎょうとく)". */
const apiReading = (shikonaJp: string) => /[(（]([ぁ-ゖー]+)[)）]/.exec(shikonaJp)?.[1] ?? null

// ---------------------------------------------------------------------------

const argBasho = process.argv.indexOf('--basho')
const basho = argBasho > -1 ? process.argv[argBasho + 1] : await latestBasho()
console.log(`Banzuke: ${basho}`)

const { records } = await getJson<{ records: ApiRikishi[] }>(`${API}/rikishis?intai=false&limit=1000`)
const byId = new Map(records.map((r) => [r.id, r]))

const out: object[] = []
const problems: string[] = []

for (const division of DIVISIONS) {
  const banzuke = await getJson<{ east: BanzukeEntry[]; west: BanzukeEntry[] }>(
    `${API}/basho/${basho}/banzuke/${division}`,
  )
  const entries = [...banzuke.east, ...banzuke.west].sort((a, b) => a.rankValue - b.rankValue)
  console.log(`${division}: ${entries.length} rikishi`)

  for (const e of entries) {
    const label = `${e.shikonaEn} (${e.shikonaJp.trim()}, ${e.rank})`
    const info = byId.get(e.rikishiID)
    const jsa = info?.nskId ? await jsaReading(info.nskId) : null
    const fromApi = apiReading(e.shikonaJp)
    // Prefer the JSA reading; fall back to Sumo-API's. Either must spell the English name.
    const kana = [jsa, fromApi].find((k) => k && sameName(k, e.shikonaEn))
    if (!kana) {
      const tried = [jsa && `JSA ${jsa}`, fromApi && `Sumo-API ${fromApi}`].filter(Boolean).join(', ')
      problems.push(`${label}: ${tried ? `${tried} doesn't match "${e.shikonaEn}"` : 'no reading found'}`)
      continue
    }
    out.push({
      kana,
      kanji: e.shikonaJp.split(/[ 　(（]/)[0],
      en: e.shikonaEn,
      rank: e.rank,
      division,
      heya: info.heya ?? '',
    })
  }
}

writeFileSync(
  OUT,
  JSON.stringify({
    basho,
    generated: new Date().toISOString().slice(0, 10),
    source: 'Sumo-API.com (banzuke); Japan Sumo Association (readings)',
    rikishi: out,
  }),
)

console.log(`\nWrote ${out.length} rikishi to ${OUT}`)
if (problems.length) {
  console.log(`\nLeft out ${problems.length}:`)
  for (const p of problems) console.log(`  - ${p}`)
}
