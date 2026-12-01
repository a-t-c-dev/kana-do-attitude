export interface Word {
  kana: string
  meaning: string
  band?: number // JMdict frequency band: 1 = most common … 48, 49 = common but unranked
  kanji?: string // shown after the word is finished (sumo mode)
  en?: string // official English spelling, shown if it differs from the Hepburn romaji
  tag?: string // extra label next to the script badge, e.g. the division
}

// A small hand-picked list, used until the full list (public/words.json,
// built from JMdict by `npm run words`) has loaded, or if it fails to load.
export const STARTER_WORDS: Word[] = [
  // Hiragana
  { kana: 'ねこ', meaning: 'cat' },
  { kana: 'いぬ', meaning: 'dog' },
  { kana: 'さかな', meaning: 'fish' },
  { kana: 'すし', meaning: 'sushi' },
  { kana: 'さくら', meaning: 'cherry blossom' },
  { kana: 'やま', meaning: 'mountain' },
  { kana: 'かわ', meaning: 'river' },
  { kana: 'みず', meaning: 'water' },
  { kana: 'ともだち', meaning: 'friend' },
  { kana: 'ありがとう', meaning: 'thank you' },
  { kana: 'でんしゃ', meaning: 'train' },
  { kana: 'きょう', meaning: 'today' },
  { kana: 'がっこう', meaning: 'school' },
  { kana: 'しゃしん', meaning: 'photograph' },
  { kana: 'ひこうき', meaning: 'aeroplane' },
  { kana: 'おちゃ', meaning: 'green tea' },
  { kana: 'きって', meaning: 'postage stamp' },
  { kana: 'べんきょう', meaning: 'study' },
  { kana: 'にほん', meaning: 'Japan' },
  { kana: 'ひらがな', meaning: 'hiragana' },
  // Katakana
  { kana: 'コーヒー', meaning: 'coffee' },
  { kana: 'テレビ', meaning: 'television' },
  { kana: 'パン', meaning: 'bread' },
  { kana: 'カメラ', meaning: 'camera' },
  { kana: 'ラーメン', meaning: 'ramen' },
  { kana: 'アイスクリーム', meaning: 'ice cream' },
  { kana: 'ホテル', meaning: 'hotel' },
  { kana: 'タクシー', meaning: 'taxi' },
  { kana: 'パーティー', meaning: 'party' },
  { kana: 'コンピューター', meaning: 'computer' },
  { kana: 'チョコレート', meaning: 'chocolate' },
  { kana: 'ゲーム', meaning: 'game' },
  { kana: 'カタカナ', meaning: 'katakana' },
  { kana: 'ベッド', meaning: 'bed' },
]

type RawWord = [kana: string, meaning: string, band: number, script: 'h' | 'k']

export async function loadWordList(): Promise<Word[]> {
  const res = await fetch(`${import.meta.env.BASE_URL}words.json`)
  if (!res.ok) throw new Error(`words.json: ${res.status}`)
  const data = (await res.json()) as { words: RawWord[] }
  const words = data.words.map(([kana, meaning, band]) => ({ kana, meaning, band }))
  if (!words.length) throw new Error('words.json is empty')
  return words
}

// ---- Weighted selection ----------------------------------------------------
// Each band down is 10% less likely than the one above, so the top ~6,000 words
// make up about half of all picks while rarer words still turn up now and then.
// "Unranked" words (band 49) are a mix, including most everyday loanwords
// such as コーヒー, so they get a fixed middling weight: roughly 30% of picks.
const DECAY = 0.9
const UNRANKED_WEIGHT = 0.25

const weightOf = (w: Word) =>
  w.band === undefined ? 1 : w.band >= 49 ? UNRANKED_WEIGHT : DECAY ** (w.band - 1)

/** Returns a function that picks a random word, favouring common ones. */
export function createPicker(words: Word[]) {
  const cumulative: number[] = []
  let total = 0
  for (const w of words) cumulative.push((total += weightOf(w)))

  const pickOnce = () => {
    const r = Math.random() * total
    let lo = 0
    let hi = cumulative.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cumulative[mid] > r) hi = mid
      else lo = mid + 1
    }
    return words[lo]
  }

  return (exclude?: Word): Word => {
    if (words.length < 2) return words[0]
    let w = pickOnce()
    while (w.kana === exclude?.kana) w = pickOnce()
    return w
  }
}

// ---- Sumo mode ---------------------------------------------------------------

interface RawRikishi {
  kana: string
  kanji: string
  en: string
  rank: string
  division: string
  heya: string
}

export interface RikishiList {
  words: Word[]
  basho: string // e.g. "November 2026"
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export async function loadRikishi(): Promise<RikishiList> {
  const res = await fetch(`${import.meta.env.BASE_URL}rikishi.json`)
  if (!res.ok) throw new Error(`rikishi.json: ${res.status}`)
  const data = (await res.json()) as { basho: string; rikishi: RawRikishi[] }
  if (!data.rikishi.length) throw new Error('rikishi.json is empty')
  const year = data.basho.slice(0, 4)
  const month = MONTHS[Number(data.basho.slice(4)) - 1]
  return {
    basho: `${month} ${year}`,
    words: data.rikishi.map((r) => ({
      kana: r.kana,
      kanji: r.kanji,
      en: r.en,
      meaning: [r.rank, r.heya && `${r.heya} stable`].filter(Boolean).join(' · '),
      tag: r.division,
    })),
  }
}

export const scriptOf = (kana: string) =>
  /[゠-ヿ]/.test(kana) ? 'Katakana' : 'Hiragana'
