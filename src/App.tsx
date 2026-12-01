import { useEffect, useMemo, useState } from 'react'
import KanaTile from './KanaTile'
import { createPicker, loadRikishi, loadWordList, STARTER_WORDS, type RikishiList, type Word } from './words'
import { clearStats, loadStats, mostMissed, recordWord, type CellResult } from './stats'
import './App.css'


type Mode = 'words' | 'sumo'
const MODE_KEY = 'kana-do-attitude:mode'

function savedMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === 'sumo' ? 'sumo' : 'words'
  } catch {
    return 'words'
  }
}

export default function App() {
  // Start on the built-in list; swap to the full JMdict list once it has loaded.
  const [words, setWords] = useState<Word[]>(STARTER_WORDS)
  const [rikishi, setRikishi] = useState<RikishiList | null>(null)
  const [mode, setMode] = useState<Mode>('words')
  const [sumoError, setSumoError] = useState('')

  const pool = mode === 'sumo' && rikishi ? rikishi.words : words
  const pickWord = useMemo(() => createPicker(pool), [pool])
  const [word, setWord] = useState(() => createPicker(STARTER_WORDS)())

  const switchMode = async (to: Mode) => {
    setSumoError('')
    let list = rikishi
    if (to === 'sumo' && !list) {
      try {
        list = await loadRikishi()
        setRikishi(list)
      } catch (err) {
        console.warn(err)
        setSumoError("Couldn't load the rikishi list. Try again later.")
        return
      }
    }
    setMode(to)
    try {
      localStorage.setItem(MODE_KEY, to)
    } catch {
      // not persisted; fine
    }
    setWord(createPicker(to === 'sumo' && list ? list.words : words)())
    setRound((r) => r + 1)
  }

  // Restore sumo mode from a previous visit.
  useEffect(() => {
    if (savedMode() === 'sumo') void switchMode('sumo')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [round, setRound] = useState(0) // remounts the tile for every new word
  const [score, setScore] = useState({ perfect: 0, played: 0 })

  const [stats, setStats] = useState(loadStats)
  const tricky = mostMissed(stats)

  useEffect(() => {
    loadWordList()
      .then(setWords)
      .catch((err) => console.warn('Using the starter word list:', err))
  }, [])

  const next = (results: CellResult[]) => {
    const perfect = results.every((r) => !r.missed)
    setStats((s) => recordWord(s, results))
    setScore((s) => ({ perfect: s.perfect + (perfect ? 1 : 0), played: s.played + 1 }))
    setWord(pickWord(word))
    setRound((r) => r + 1)
  }

  return (
    <main>
      <header>
        <h1>
          Kana <span>Do</span> Attitude
        </h1>
        <p className="tagline">Type the romaji for each sound. Stuck? Click a character to reveal it.</p>
        <button
          className={`mode-toggle ${mode === 'sumo' ? 'on' : ''}`}
          aria-pressed={mode === 'sumo'}
          onClick={() => switchMode(mode === 'sumo' ? 'words' : 'sumo')}
        >
          {mode === 'sumo' ? (
            '← Back to everyday words'
          ) : (
            <>
              <span lang="ja">相撲</span> Sumo mode
            </>
          )}
        </button>
        {mode === 'sumo' && rikishi && (
          <p className="mode-note">Ring names from the top three divisions, {rikishi.basho} banzuke</p>
        )}
        {sumoError && <p className="mode-note error">{sumoError}</p>}
      </header>

      <KanaTile key={round} word={word} onNext={next} />

      {tricky.length > 0 && (
        <section className="tricky" aria-labelledby="tricky-heading">
          <div className="tricky-head">
            <h2 id="tricky-heading">Most missed</h2>
            <button
              className="link"
              onClick={() => {
                if (confirm('Clear all your miss counts?')) setStats(clearStats())
              }}
            >
              Reset
            </button>
          </div>
          <ol>
            {tricky.map((t) => (
              <li key={t.text}>
                <span className="t-kana" lang="ja">
                  {t.text}
                </span>
                <span className="t-romaji">{t.romaji}</span>
                <span className="t-count">
                  {t.wrong} / {t.seen}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <footer>
        {score.played > 0 && (
          <p>
            {score.perfect} / {score.played} words perfect first time
          </p>
        )}
        {mode === 'sumo' && rikishi && (
          <p className="credit">
            Sumo data provided by <a href="https://www.sumo-api.com/">Sumo-API.com</a>. Name readings from
            the <a href="https://www.sumo.or.jp/">Japan Sumo Association</a>.
          </p>
        )}
        <p className="credit">
          {words === STARTER_WORDS
            ? `${words.length} starter words.`
            : `${words.length.toLocaleString()} words from `}
          {words !== STARTER_WORDS && (
            <>
              <a href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project">JMdict</a>,
              {' '}© <a href="https://www.edrdg.org/">EDRDG</a>, used under{' '}
              <a href="https://www.edrdg.org/edrdg/licence.html">CC BY-SA 4.0</a>.
            </>
          )}
        </p>
      </footer>
    </main>
  )
}
