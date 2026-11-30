'use client'

import { Sheet } from './sheet'

// The end of a check, in a sheet of its own, like the selfie's: a ring that
// closes and a tick that draws when it worked; a ring and an exclamation mark
// when it couldn't be done (the ID service down, say). The ring and the mark
// are drawn as the sheet opens; reduced motion shows them still.
//
// Errors the person can fix in the form (a digit short, a wrong code) stay
// inline, under the field, where the fix is.

export type OutcomeKind = 'done' | 'problem'

export function OutcomeIcon({ kind }: { kind: OutcomeKind }) {
  // The selfie's own pieces (live-selfie.tsx): its ring, its tinted disc and
  // its tick, so a check that worked looks the same everywhere.
  return (
    <div className={`outcome-stage ${kind}`} aria-hidden="true">
      <svg className="selfie-ring" viewBox="0 0 120 120">
        <circle className="track" cx="60" cy="60" r="58" pathLength={100} />
        <circle className="arc" cx="60" cy="60" r="58" pathLength={100} strokeDasharray="100" />
      </svg>
      <div className="outcome-disc">
        {kind === 'done'
          ? <svg className="selfie-tick" viewBox="0 0 48 48"><path d="M14 25l7 7 14-15" pathLength={1} /></svg>
          : <svg className="outcome-bang" viewBox="0 0 48 48"><path d="M24 13v14" pathLength={1} /><circle cx="24" cy="34.5" r="2.4" /></svg>}
      </div>
    </div>
  )
}

export function OutcomeSheet({ kind, eyebrow, title, text, onClose, primary, secondary }: {
  kind: OutcomeKind
  eyebrow?: string
  title: string
  text: string
  onClose: () => void
  primary: { label: string; onClick: () => void }
  secondary?: { label: string; onClick: () => void }
}) {
  return (
    <Sheet eyebrow={eyebrow} title={title} quietTitle onClose={onClose} centred
      foot={<>
        {secondary && <button type="button" className="btn soft" onClick={secondary.onClick}>{secondary.label}</button>}
        <button type="button" className={`btn${secondary ? '' : ' outcome-one'}`} onClick={primary.onClick}>{primary.label}</button>
      </>}>
      <div className={`outcome outcome-${kind}`} role={kind === 'problem' ? 'alert' : 'status'}>
        <OutcomeIcon kind={kind} />
        <p className="outcome-title" aria-hidden="true">{title}</p>
        <p className="outcome-text">{text}</p>
      </div>
    </Sheet>
  )
}
