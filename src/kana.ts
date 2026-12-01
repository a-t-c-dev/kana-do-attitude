// Kana → romaji tables and a tokenizer that splits a word into "sound cells".
// The first reading in each list is the canonical (Hepburn) one shown as the answer;
// any others are also accepted (e.g. si / tu / hu).

const HIRAGANA: Record<string, string[]> = {
  あ: ['a'], い: ['i'], う: ['u'], え: ['e'], お: ['o'],
  か: ['ka'], き: ['ki'], く: ['ku'], け: ['ke'], こ: ['ko'],
  が: ['ga'], ぎ: ['gi'], ぐ: ['gu'], げ: ['ge'], ご: ['go'],
  さ: ['sa'], し: ['shi', 'si'], す: ['su'], せ: ['se'], そ: ['so'],
  ざ: ['za'], じ: ['ji', 'zi'], ず: ['zu'], ぜ: ['ze'], ぞ: ['zo'],
  た: ['ta'], ち: ['chi', 'ti'], つ: ['tsu', 'tu'], て: ['te'], と: ['to'],
  だ: ['da'], ぢ: ['ji', 'di'], づ: ['zu', 'du'], で: ['de'], ど: ['do'],
  な: ['na'], に: ['ni'], ぬ: ['nu'], ね: ['ne'], の: ['no'],
  は: ['ha'], ひ: ['hi'], ふ: ['fu', 'hu'], へ: ['he'], ほ: ['ho'],
  ば: ['ba'], び: ['bi'], ぶ: ['bu'], べ: ['be'], ぼ: ['bo'],
  ぱ: ['pa'], ぴ: ['pi'], ぷ: ['pu'], ぺ: ['pe'], ぽ: ['po'],
  ま: ['ma'], み: ['mi'], む: ['mu'], め: ['me'], も: ['mo'],
  や: ['ya'], ゆ: ['yu'], よ: ['yo'],
  ら: ['ra'], り: ['ri'], る: ['ru'], れ: ['re'], ろ: ['ro'],
  わ: ['wa'], を: ['wo', 'o'], ん: ['n'],
}

// Katakana sits exactly 0x60 code points above hiragana.
const toKatakana = (s: string) =>
  [...s].map((c) => String.fromCharCode(c.charCodeAt(0) + 0x60)).join('')

const BASE: Record<string, string[]> = { ...HIRAGANA, ヴ: ['vu'] }
for (const [h, r] of Object.entries(HIRAGANA)) BASE[toKatakana(h)] = r

const SMALL_Y: Record<string, string> = {
  ゃ: 'a', ゅ: 'u', ょ: 'o', ャ: 'a', ュ: 'u', ョ: 'o',
}

// Katakana-only combinations used for loanwords.
const EXTENDED: Record<string, string[]> = {
  ファ: ['fa'], フィ: ['fi'], フェ: ['fe'], フォ: ['fo'],
  ティ: ['ti'], ディ: ['di'], トゥ: ['tu'], ドゥ: ['du'],
  ウィ: ['wi'], ウェ: ['we'], ウォ: ['wo'],
  シェ: ['she'], ジェ: ['je'], チェ: ['che'], ツァ: ['tsa'], イェ: ['ye'],
  ヴァ: ['va'], ヴィ: ['vi'], ヴェ: ['ve'], ヴォ: ['vo'],
}

const SOKUON = new Set(['っ', 'ッ'])
const CHOONPU = 'ー'

export interface Cell {
  text: string // the kana shown in the cell, e.g. "きょ" or "って"
  answers: string[] // accepted romaji, canonical first
}

function yoon(base: string[], vowel: string): string[] {
  const out: string[] = []
  for (const r of base) {
    const stem = r.slice(0, -1) // "ki" → "k", "shi" → "sh"
    if (stem.endsWith('h')) out.push(stem + vowel) // sha, cha
    else if (stem === 'j') out.push('j' + vowel, 'jy' + vowel) // ja, jya
    else out.push(stem + 'y' + vowel) // kya, sya, tya
  }
  return out
}

function geminate(answers: string[]): string[] {
  const out: string[] = []
  for (const r of answers) {
    if (r.startsWith('ch')) out.push('t' + r, 'c' + r) // tchi / cchi
    else if (/^[aeiou]/.test(r)) out.push(r)
    else out.push(r[0] + r)
  }
  return out
}

export function tokenize(word: string): Cell[] {
  const chars = [...word]
  const cells: Cell[] = []
  let pendingSokuon = ''

  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]
    const next = chars[i + 1]

    if (SOKUON.has(c)) {
      if (i === chars.length - 1) cells.push({ text: c, answers: ['xtsu', 'ltu'] })
      else pendingSokuon = c // remember which small tsu (っ or ッ) to show
      continue
    }

    let cell: Cell
    if (c === CHOONPU) {
      // Long-vowel mark: repeat the previous vowel.
      const prev = cells[cells.length - 1]?.answers[0] ?? ''
      const vowel = prev.slice(-1)
      cell = { text: c, answers: vowel ? [vowel, '-'] : ['-'] }
    } else if (next && SMALL_Y[next] && BASE[c]?.[0].endsWith('i')) {
      cell = { text: c + next, answers: yoon(BASE[c], SMALL_Y[next]) }
      i++
    } else if (next && EXTENDED[c + next]) {
      cell = { text: c + next, answers: EXTENDED[c + next] }
      i++
    } else if (BASE[c]) {
      cell = { text: c, answers: BASE[c] }
    } else {
      cell = { text: c, answers: [c] } // unknown character: type it as-is
    }

    if (pendingSokuon) {
      cell = { text: pendingSokuon + cell.text, answers: geminate(cell.answers) }
      pendingSokuon = ''
    }
    cells.push(cell)
  }
  return cells
}

// ---- Deciding when a typed cell is "finished" -------------------------------
// We know every romaji string any cell could ever accept. Once what the user
// typed can't grow into a longer valid syllable, the cell is done and we judge it.

const TOKENS = new Set<string>()
const PREFIXES = new Set<string>()
{
  const units = [
    ...Object.keys(BASE),
    ...Object.keys(EXTENDED),
    ...Object.keys(BASE).flatMap((k) => Object.keys(SMALL_Y).map((y) => k + y)),
  ]
  for (const u of units) {
    for (const cell of [...tokenize(u), ...tokenize('っ' + u)]) {
      for (const a of cell.answers) TOKENS.add(a)
    }
  }
  TOKENS.add('-')
  for (const t of TOKENS) for (let i = 1; i < t.length; i++) PREFIXES.add(t.slice(0, i))
}

/** True when `typed` can no longer become a different valid syllable. */
export function isFinished(typed: string): boolean {
  if (!typed) return false
  if (typed.length >= 5) return true
  if (PREFIXES.has(typed)) return false // could still be extended, e.g. "n" → "na"
  return true // either a complete syllable or gibberish
}

export function normalize(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z-]/g, '')
}
