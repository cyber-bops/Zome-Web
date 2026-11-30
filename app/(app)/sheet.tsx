'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CrossIcon } from '../icons'

// A pop-up as a paper slip: a head (a small label, the title, a close cross),
// a body, and a foot of one or two buttons. Escape or a click outside closes it.
//
// Where it opens (owner, 29 November 2026): on a laptop, over the column it
// was opened from, so the card seems to open up in place; the selfie, which
// needs the person's full attention, `centred` on the screen. On a phone,
// always from the bottom of the screen.
export function Sheet({ title, eyebrow, lede, onClose, foot, children, centred, quietTitle }: {
  title: string
  eyebrow?: string
  lede?: string
  onClose: () => void
  foot?: React.ReactNode
  children?: React.ReactNode
  centred?: boolean
  // The title is for screen readers only: the body says it (OutcomeSheet).
  quietTitle?: boolean
}) {
  const [host, setHost] = useState<HTMLElement | null | undefined>(undefined)
  const own = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const wide = window.matchMedia?.('(min-width: 1000px)').matches
    const from = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const column = !centred && wide ? from?.closest<HTMLElement>('.view > *') ?? null : null
    column?.classList.add('sheet-host')
    setHost(column)
    return () => column?.classList.remove('sheet-host')
  }, [centred])
  useEffect(() => {
    if (host === undefined) return
    // Escape closes the top sheet only: a face check over a payment closes
    // alone.
    const key = (e: KeyboardEvent) => {
      const all = document.querySelectorAll('.modal-backdrop')
      if (e.key === 'Escape' && all[all.length - 1] === own.current) onClose()
    }
    document.addEventListener('keydown', key)
    if (!host) document.body.classList.add('locked')
    return () => {
      document.removeEventListener('keydown', key)
      // The page stays still while another sheet over it is still open.
      setTimeout(() => { if (!document.querySelector('.modal-backdrop:not(.in-place)')) document.body.classList.remove('locked') }, 0)
    }
  }, [onClose, host])
  if (host === undefined) return null
  return createPortal(
    <div ref={own} className={`modal-backdrop${host ? ' in-place' : ''}`} role="presentation" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          {eyebrow && <span className="lbl">{eyebrow}</span>}
          <h2 className={quietTitle ? 'sr' : undefined}>{title}</h2>
          {lede && <p>{lede}</p>}
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close"><CrossIcon /></button>
        </div>
        {children && <div className="modal-body">{children}</div>}
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>,
    host ?? document.body,
  )
}
