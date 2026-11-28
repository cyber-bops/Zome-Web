'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { call, Refused } from '@/lib/client'
import { Sheet } from '../sheet'

// The profile photo (ADR-0063). A chosen picture opens in a crop step: the
// person drags it and zooms until the circle shows what they want, and only
// that square, at most 512 pixels, is sent. The server checks what it really
// is from its bytes, re-encodes it (dropping where it was taken and the phone
// that took it) and keeps it private, shown here through a link that works
// for an hour.

const SIDE = 512
const MAX_ZOOM = 4

type Picked = { url: string; bitmap: ImageBitmap }

async function open(file: File): Promise<Picked> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Choose a JPEG, PNG or WebP photo.')
  if (file.size > 15 * 1024 * 1024) throw new Error('That photo is over 15 MB. Choose a smaller one.')
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('That photo couldn’t be opened. Try another.') })
  return { url: URL.createObjectURL(file), bitmap }
}

export function ProfilePhoto({ initials, photoUrl }: { initials: string; photoUrl?: string }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<'' | 'upload' | 'remove'>('')
  const [problem, setProblem] = useState<string | null>(null)
  const [picked, setPicked] = useState<Picked | null>(null)

  const close = useCallback(() => {
    setPicked(p => { if (p) { URL.revokeObjectURL(p.url); p.bitmap.close() } return null })
  }, [])

  async function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setProblem(null)
    try {
      setPicked(await open(file))
    } catch (err) {
      setProblem((err as Error).message)
    }
  }

  async function upload(content: string) {
    setBusy('upload'); setProblem(null)
    try {
      await call('me/photo', 'PUT', { content })
      close()
      router.refresh()
    } catch (err) {
      close()
      setProblem(err instanceof Refused ? err.message : 'That didn’t work this time. Please try again.')
    } finally {
      setBusy('')
    }
  }

  async function remove() {
    setBusy('remove'); setProblem(null)
    try {
      await call('me/photo', 'DELETE')
      router.refresh()
    } catch (err) {
      setProblem(err instanceof Refused ? err.message : 'That didn’t work this time. Please try again.')
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <div className="photo-row">
        <button type="button" className="avatar photo-btn" aria-label={photoUrl ? 'Change your photo' : 'Add a photo'}
          disabled={!!busy} onClick={() => input.current?.click()}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photoUrl ? <img src={photoUrl} alt="" referrerPolicy="no-referrer" /> : initials}
        </button>
        <div className="grow">
          <b>{photoUrl ? 'Your photo' : 'No photo yet'}</b>
          <span className="sub">A JPEG, PNG or WebP. You choose how it’s framed.</span>
          <div className="photo-actions">
          <button type="button" className="btn soft small" disabled={!!busy} onClick={() => input.current?.click()}>
            {photoUrl ? 'Change' : 'Add photo'}
          </button>
          {photoUrl && <button type="button" className="btn danger small" disabled={!!busy} onClick={remove}>
            {busy === 'remove' ? 'Removing…' : 'Remove'}
          </button>}
          </div>
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={choose} />
      </div>
      {problem && <p className="problem gap" role="alert">{problem}</p>}
      {picked && <Cropper picked={picked} busy={busy === 'upload'} onCancel={close} onDone={upload} />}
    </>
  )
}

// Cropper shows the picture under a circle. Dragging moves it, the slider
// (or the mouse wheel) zooms it, and the picture always covers the circle, so
// there is never an empty edge.
function Cropper({ picked, busy, onCancel, onDone }: {
  picked: Picked; busy: boolean; onCancel: () => void; onDone: (content: string) => void
}) {
  const stage = useRef<HTMLDivElement>(null)
  const [view, setView] = useState(280)
  const { width: w, height: h } = picked.bitmap
  const [zoom, setZoom] = useState(1)
  const [at, setAt] = useState({ x: 0, y: 0 }) // the picture's top-left corner, in stage pixels
  const drag = useRef<{ id: number; x: number; y: number; ax: number; ay: number } | null>(null)

  const scaleFor = useCallback((z: number) => (view / Math.min(w, h)) * z, [view, w, h])
  const clamp = useCallback((x: number, y: number, z: number) => {
    const k = scaleFor(z)
    return { x: Math.min(0, Math.max(view - w * k, x)), y: Math.min(0, Math.max(view - h * k, y)) }
  }, [scaleFor, view, w, h])

  // Size the stage to the screen, and start centred.
  useEffect(() => {
    const size = Math.round(stage.current?.getBoundingClientRect().width ?? 280)
    setView(size)
    const k = size / Math.min(w, h)
    setAt({ x: (size - w * k) / 2, y: (size - h * k) / 2 })
  }, [w, h])

  function zoomTo(next: number) {
    const z = Math.min(MAX_ZOOM, Math.max(1, next))
    // Keep the middle of the circle on the same part of the picture.
    const k0 = scaleFor(zoom), k1 = scaleFor(z)
    const cx = (view / 2 - at.x) / k0, cy = (view / 2 - at.y) / k0
    setZoom(z)
    setAt(clamp(view / 2 - cx * k1, view / 2 - cy * k1, z))
  }

  function down(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ax: at.x, ay: at.y }
  }
  function move(e: React.PointerEvent) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    setAt(clamp(d.ax + e.clientX - d.x, d.ay + e.clientY - d.y, zoom))
  }
  function up(e: React.PointerEvent) {
    if (drag.current?.id === e.pointerId) drag.current = null
  }
  function key(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 20 : 6
    const by = ({ ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] } as Record<string, number[]>)[e.key]
    if (by) { e.preventDefault(); setAt(clamp(at.x + by[0], at.y + by[1], zoom)) }
    if (e.key === '+' || e.key === '=') zoomTo(zoom + 0.1)
    if (e.key === '-') zoomTo(zoom - 0.1)
  }

  function save() {
    const k = scaleFor(zoom)
    const side = view / k
    const out = Math.max(32, Math.min(SIDE, Math.round(side)))
    const canvas = document.createElement('canvas')
    canvas.width = out; canvas.height = out
    canvas.getContext('2d')?.drawImage(picked.bitmap, -at.x / k, -at.y / k, side, side, 0, 0, out, out)
    onDone(canvas.toDataURL('image/jpeg', 0.9))
  }

  const k = scaleFor(zoom)
  return (
    <Sheet eyebrow="Profile photo" title="Position your photo" lede="Drag to move it, and zoom until your face fits the circle." onClose={onCancel}
      foot={<>
        <button type="button" className="btn soft" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="button" className="btn" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Use this photo'}</button>
      </>}>
      <div className="crop">
        <div ref={stage} className="crop-stage" tabIndex={0} role="application" aria-label="Photo position. Drag, or use the arrow keys. Plus and minus zoom."
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
          onWheel={e => zoomTo(zoom - e.deltaY * 0.002)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picked.url} alt="" draggable={false}
            style={{ width: w * k, height: h * k, transform: `translate(${at.x}px, ${at.y}px)` }} />
          <span className="crop-ring" aria-hidden="true" />
        </div>
        <label className="crop-zoom">
          <span className="sr">Zoom</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6" /><path d="M8 11h6M20 20l-4.5-4.5" /></svg>
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={e => zoomTo(Number(e.target.value))} />
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6" /><path d="M8 11h6M11 8v6M20 20l-4.5-4.5" /></svg>
        </label>
      </div>
    </Sheet>
  )
}
