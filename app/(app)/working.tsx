'use client'

import { useEffect, useState } from 'react'

// What a check is doing while the person waits (owner, 30 November 2026):
// a turning ring and words that move on as time passes, so a slow answer
// from the ID service still looks alive. Each step shows from `at`
// milliseconds after the wait began.

export type WorkStep = { at: number; text: string }

export function Working({ steps }: { steps: WorkStep[] }) {
  const [now, setNow] = useState(0)
  useEffect(() => {
    const started = Date.now()
    const tick = setInterval(() => setNow(Date.now() - started), 400)
    return () => clearInterval(tick)
  }, [])
  const current = [...steps].reverse().find(s => now >= s.at) ?? steps[0]
  return (
    <div className="working" role="status" aria-live="polite">
      <svg className="working-ring" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" className="track" />
        <circle cx="12" cy="12" r="9.5" className="arc" pathLength={100} strokeDasharray="28 72" />
      </svg>
      <span key={current.text} className="working-text">{current.text}</span>
      <span className="working-bar" aria-hidden="true" />
    </div>
  )
}
