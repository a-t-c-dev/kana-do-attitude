import { useEffect, useMemo, useState } from 'react'
import KanaTile from './KanaTile'
import { createPicker, loadWordList, STARTER_WORDS, type Word } from './words'
import { clearStats, loadStats, mostMissed, recordWord, type CellResult } from './stats'
import './App.css'


export default function App() {
  // Start on the built-in list; swap to the full JMdict list once it has loaded.
  const [words, setWords] = useState<Word[]>(STARTER_WORDS)
  const pickWord = useMemo(() => createPicker(words), [words])
  const [word, setWord] = useState(() => createPicker(STARTER_WORDS)())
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
