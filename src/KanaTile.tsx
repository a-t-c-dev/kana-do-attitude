import { useEffect, useMemo, useRef, useState } from 'react'
import { isFinished, normalize, tokenize } from './kana'
import type { CellResult } from './stats'
import { scriptOf, type Word } from './words'

type Status = 'empty' | 'correct' | 'wrong'

interface CellState {
  value: string
  status: Status
  missed: boolean // got it wrong at least once
}

interface Props {
  word: Word
  onNext: (results: CellResult[]) => void
}

export default function KanaTile({ word, onNext }: Props) {
  const cells = useMemo(() => tokenize(word.kana), [word.kana])
  const [state, setState] = useState<CellState[]>(() =>
    cells.map(() => ({ value: '', status: 'empty', missed: false })),
  )
  // Latest state, readable synchronously by handlers firing faster than React re-renders.
  const latest = useRef(state)
  const commit = (next: CellState[]) => {
    latest.current = next
    setState(next)
  }
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const nextButton = useRef<HTMLButtonElement | null>(null)

  const done = state.every((c) => c.status !== 'empty')
  const allCorrect = state.every((c) => c.status === 'correct')
  const firstTry = state.every((c) => !c.missed)

  useEffect(() => {
    inputs.current[0]?.focus()
  }, [])

  useEffect(() => {
    if (done) nextButton.current?.focus()
  }, [done])

  const focusCell = (i: number) => {
    const el = inputs.current[i]
    if (el) {
      el.focus()
      el.select()
    }
  }

  /** Move to the next cell that still needs an answer, wrapping round. */
  const advanceFrom = (i: number, next: CellState[]) => {
    for (let step = 1; step <= next.length; step++) {
      const j = (i + step) % next.length
      if (next[j].status === 'empty') return focusCell(j)
    }
  }

  /**
   * Feed typed text into cell i. As soon as a leading chunk forms a finished
   * syllable, the cell is judged and anything left over spills into the next
   * empty cell, so fast typing or pasting a whole word still works.
   */
  const judge = (i: number, value: string, force = false) => {
    const next = latest.current.map((c) => ({ ...c }))
    let cellIndex = i
    let rest = value
    let lastJudged = -1

    while (cellIndex !== -1) {
      const answers = cells[cellIndex].answers
      let take = 0
      for (let n = 1; n <= rest.length; n++) {
        const chunk = rest.slice(0, n)
        if (answers.includes(chunk) || isFinished(chunk)) {
          take = n
          break
        }
      }
      if (!take && force && rest) take = rest.length

      const cell = next[cellIndex]
      if (!take) {
        cell.value = rest
        cell.status = 'empty'
        break
      }
      const chunk = rest.slice(0, take)
      cell.value = chunk
      cell.status = answers.includes(chunk) ? 'correct' : 'wrong'
      cell.missed ||= cell.status === 'wrong'
      lastJudged = cellIndex
      rest = rest.slice(take)
      force = false
      if (!rest) break
      cellIndex = next.findIndex((c, j) => j > cellIndex && c.status === 'empty')
    }

    commit(next)
    if (lastJudged !== -1 && !rest) advanceFrom(lastJudged, next)
    else if (cellIndex !== -1 && cellIndex !== i) inputs.current[cellIndex]?.focus()
  }

  /** Give up on a cell: show its romaji and count it as a miss. */
  const reveal = (i: number) => {
    const cell = latest.current[i]
    if (cell.status === 'correct' || (cell.status === 'wrong' && !cell.value)) return
    const next = latest.current.map((c, j) =>
      j === i ? { value: '', status: 'wrong' as const, missed: true } : c,
    )
    commit(next)
    advanceFrom(i, next)
  }

  const retry = (i: number) => {
    if (latest.current[i].status !== 'wrong') return
    commit(latest.current.map((c, j) => (j === i ? { ...c, value: '', status: 'empty' } : c)))
  }

  const onKeyDown = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    const cell = latest.current[i]
    if ((e.key === 'Enter' || e.key === ' ') && cell.status === 'empty' && cell.value) {
      e.preventDefault()
      judge(i, cell.value, true)
    } else if (e.key === 'Backspace' && !cell.value && i > 0) {
      e.preventDefault()
      commit(latest.current.map((c, j) => (j === i - 1 ? { ...c, value: '', status: 'empty' } : c)))
      focusCell(i - 1)
    } else if (e.key === 'ArrowLeft' && i > 0) {
      e.preventDefault()
      focusCell(i - 1)
    } else if (e.key === 'ArrowRight' && i < cells.length - 1) {
      e.preventDefault()
      focusCell(i + 1)
    }
  }

  return (
    <section className="tile" aria-label={`${scriptOf(word.kana)} word`}>
      <div className="tile-meta">
        <span className={`badge ${scriptOf(word.kana).toLowerCase()}`}>
          {scriptOf(word.kana)}
          {word.tag && <span className="tag"> · {word.tag}</span>}
        </span>
        <span className="cell-count">
          {cells.length} sound{cells.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="cells">
        {cells.map((cell, i) => {
          const s = state[i]
          return (
            <div key={i} className={`cell ${s.status}`}>
              <button
                type="button"
                className="kana"
                lang="ja"
                onClick={() => reveal(i)}
                disabled={s.status === 'correct'}
                title={s.status === 'correct' ? undefined : 'Show the romaji'}
                aria-label={`${cell.text}, show romaji`}
              >
                {cell.text}
              </button>
              <input
                ref={(el) => {
                  inputs.current[i] = el
                }}
                value={s.value}
                readOnly={s.status === 'correct'}
                onChange={(e) => judge(i, normalize(e.target.value))}
                onKeyDown={(e) => onKeyDown(i, e)}
                onMouseDown={() => retry(i)}
                onFocus={(e) => e.target.select()}
                maxLength={5}
                size={1}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label={`Romaji for ${cell.text}`}
                aria-invalid={s.status === 'wrong'}
              />
              <div className="answer" aria-live="polite">
                {s.status === 'wrong' ? cells[i].answers[0] : ' '}
              </div>
            </div>
          )
        })}
      </div>

      <div className={`result ${done ? 'show' : ''}`}>
        {done && (
          <>
            {word.kanji && (
              <p className="kanji" lang="ja">
                {word.kanji}
              </p>
            )}
            <p className="meaning">
              <strong>{cells.map((c) => c.answers[0]).join('')}</strong>
              {word.en && word.en.toLowerCase() !== cells.map((c) => c.answers[0]).join('') && (
                <> ({word.en})</>
              )}{' '}
              · {word.meaning}
            </p>
            <p className="verdict">
              {allCorrect
                ? firstTry
                  ? 'Perfect, first time.'
                  : 'Got there in the end.'
                : 'Click a red cell to have another go, or move on.'}
            </p>
            <button ref={nextButton} onClick={() =>
                onNext(
                  cells.map((c, i) => ({ text: c.text, romaji: c.answers[0], missed: state[i].missed })),
                )
              }>
              Next word →
            </button>
          </>
        )}
      </div>
    </section>
  )
}
