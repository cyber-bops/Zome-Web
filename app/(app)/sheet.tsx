'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { CrossIcon } from '../icons'

// A pop-up as a paper slip: a head (a small label, the title, a close cross),
// a body, and a foot of one or two buttons. Escape or a click outside closes it.
// It is drawn at the top of the page (a portal), so it is always centred on
// the screen: never held inside a card that is moving or animated.
export function Sheet({ title, eyebrow, lede, onClose, foot, children }: {
  title: string
  eyebrow?: string
  lede?: string
  onClose: () => void
  foot?: React.ReactNode
  children?: React.ReactNode
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    document.body.classList.add('locked')
    return () => { document.removeEventListener('keydown', key); document.body.classList.remove('locked') }
  }, [onClose])
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  if (!ready) return null
  return createPortal(
    <div className="modal-backdrop" role="presentation" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          {eyebrow && <span className="lbl">{eyebrow}</span>}
          <h2>{title}</h2>
          {lede && <p>{lede}</p>}
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close"><CrossIcon /></button>
        </div>
        {children && <div className="modal-body">{children}</div>}
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>,
    document.body,
  )
}
