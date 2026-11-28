'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { FaceLandmarker } from '@mediapipe/tasks-vision'

// LiveSelfie is the active liveness check's camera (backend package
// liveness, owner 28 November 2026: "very strong"). MediaPipe's Face
// Landmarker, served from this app (public/mediapipe), tracks the face in the
// browser to guide the person: one face, inside the oval, in good light, held
// still; then the server's prompts, each photographed the moment it is seen.
// The browser only guides and captures. The server decides: it checks every
// photo with Dojah, the order, the timing, and that it's one face throughout.

export type Challenge = { id: string; actions: string[]; expires_at: string }
export type Answer = { challenge_id: string; straight: string; actions: string[]; taken_at: number[]; camera: string }

const words: Record<string, string> = { smile: 'Now smile', open_mouth: 'Now open your mouth', blink: 'Now blink slowly' }
// Virtual and phone-as-webcam cameras, refused by name. Not a guarantee, a
// first gate: the server's checks are what decide.
const virtualCamera = /obs|virtual|manycam|snap camera|xsplit|droidcam|epoccam|iriun|camo\b|ndi|splitcam|youcam|mmhmm|vcam|chromacam/i

type Step = 'loading' | 'align' | 'straight' | 'action' | 'checking' | 'failed'

export function LiveSelfie({ start, submit, onDone }: {
  start: () => Promise<Challenge>
  submit: (a: Answer) => Promise<void>
  onDone: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const tracker = useRef<FaceLandmarker | null>(null)
  const frame = useRef(0)
  const run = useRef(0) // bumps on every restart, so a stale loop stops
  const [step, setStep] = useState<Step>('loading')
  const [hint, setHint] = useState('Opening your camera…')
  const [index, setIndex] = useState(0)
  const [actions, setActions] = useState<string[]>([])
  const [problem, setProblem] = useState<string | null>(null)

  const stop = useCallback(() => {
    run.current++
    cancelAnimationFrame(frame.current)
    stream.current?.getTracks().forEach(t => t.stop())
    stream.current = null
  }, [])

  const begin = useCallback(async () => {
    stop()
    const mine = ++run.current
    setStep('loading'); setProblem(null); setIndex(0); setHint('Opening your camera…')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocamera')
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      stream.current = s
      const track = s.getVideoTracks()[0]
      if (!track || virtualCamera.test(track.label)) throw new Error('virtual')
      if (!tracker.current) {
        setHint('Getting ready…')
        const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
        const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm')
        const make = (delegate: 'GPU' | 'CPU') => FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: '/mediapipe/face_landmarker.task', delegate },
          outputFaceBlendshapes: true, runningMode: 'VIDEO', numFaces: 2,
        })
        tracker.current = await make('GPU').catch(() => make('CPU'))
      }
      if (run.current !== mine) return
      const v = video.current!
      v.srcObject = s
      await v.play().catch(() => {})
      const challenge = await start()
      if (run.current !== mine) return
      setActions(challenge.actions)
      track_(mine, challenge, track.label || 'camera')
    } catch (e) {
      const name = (e as Error)?.name === 'NotAllowedError' ? 'denied' : (e as Error)?.message
      setStep('failed')
      setProblem(name === 'denied' ? 'Camera access is off for Zome. Turn it on in your browser’s settings for this site, then try again.'
        : name === 'virtual' ? 'Use your device’s own camera, not a virtual one, then try again.'
        : name === 'nocamera' ? 'We couldn’t open a camera here. Use a phone or a computer with a camera, then try again.'
        : e instanceof Error && e.message && !/^[a-z]+$/.test(e.message) ? e.message
        : 'We couldn’t start the selfie. Please try again.')
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, stop])

  // The tracking loop: guide, then capture the straight face and each action.
  const track_ = (mine: number, challenge: Challenge, camera: string) => {
    const v = video.current!
    const shots: { straight?: string; actions: string[]; taken: number[] } = { actions: [], taken: [] }
    let phase: 'align' | 'straight' | number = 'align'
    let steadySince = 0
    let lastShot = 0
    let lastTs = -1
    const deadline = new Date(challenge.expires_at).getTime() - 5000
    setStep('align')

    const tick = () => {
      if (run.current !== mine) return
      if (Date.now() > deadline) {
        setStep('failed'); setProblem('That took a little too long. Try again.'); stop(); return
      }
      const now = performance.now()
      if (v.readyState >= 2 && now !== lastTs) {
        lastTs = now
        const r = tracker.current!.detectForVideo(v, now)
        const faces = r.faceLandmarks.length
        const shapes: Record<string, number> = {}
        r.faceBlendshapes[0]?.categories.forEach(c => { shapes[c.categoryName] = c.score })
        let smile = ((shapes.mouthSmileLeft ?? 0) + (shapes.mouthSmileRight ?? 0)) / 2
        let jaw = shapes.jawOpen ?? 0
        let blink = ((shapes.eyeBlinkLeft ?? 0) + (shapes.eyeBlinkRight ?? 0)) / 2
        // Development only, for the browser test: set the face's scores by
        // hand. Removed from production builds, where this is always false.
        if (process.env.NODE_ENV !== 'production') {
          const fake = (window as unknown as { __selfieScores?: { smile: number; jaw: number; blink: number } }).__selfieScores
          if (fake) ({ smile, jaw, blink } = fake)
        }
        const fit = faces === 1 ? placement(r.faceLandmarks[0]) : null
        const light = brightness(v)

        if (faces === 0) setHint('Put your face in the circle')
        else if (faces > 1) setHint('Only you in the picture, please')
        else if (fit === 'far') setHint('Come a little closer')
        else if (fit === 'near') setHint('Move back a little')
        else if (fit === 'off') setHint('Centre your face in the circle')
        else if (light < 60) setHint('Find more light')
        else if (phase === 'align' || phase === 'straight') {
          const neutral = smile < 0.25 && jaw < 0.12 && blink < 0.35
          if (!neutral) { setHint('Keep a straight face'); steadySince = 0 }
          else {
            if (phase === 'align') { phase = 'straight'; setStep('straight') }
            setHint('Hold still')
            steadySince ||= now
            if (now - steadySince > 900) {
              shots.straight = snap(v); shots.taken.push(Date.now()); lastShot = now
              phase = 0; setIndex(0); setStep('action'); setHint(words[challenge.actions[0]] ?? '')
            }
          }
        } else if (typeof phase === 'number' && now - lastShot > 700) {
          const want = challenge.actions[phase]
          const seen = want === 'smile' ? smile > 0.6 : want === 'open_mouth' ? jaw > 0.45 : blink > 0.6
          setHint(words[want] ?? '')
          if (seen) {
            shots.actions.push(snap(v)); shots.taken.push(Date.now()); lastShot = now
            if (phase + 1 < challenge.actions.length) {
              phase += 1; setIndex(phase); setHint(words[challenge.actions[phase]] ?? '')
            } else {
              finish(mine, challenge, shots, camera); return
            }
          }
        }
      }
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }

  const finish = async (mine: number, challenge: Challenge, shots: { straight?: string; actions: string[]; taken: number[] }, camera: string) => {
    stop()
    setStep('checking'); setHint('Checking…')
    try {
      await submit({ challenge_id: challenge.id, straight: shots.straight!, actions: shots.actions, taken_at: shots.taken, camera })
      onDone()
    } catch (e) {
      if (run.current > mine + 1) return
      setStep('failed')
      setProblem((e as Error)?.message || 'That didn’t work this time. Please try again.')
    }
  }

  useEffect(() => { void begin(); return stop }, [begin, stop])
  useEffect(() => () => { tracker.current?.close(); tracker.current = null }, [])

  const live = step === 'align' || step === 'straight' || step === 'action'
  return (
    <div className="live-selfie">
      <div className={`selfie-cam ${live ? 'live' : step}`}>
        <video ref={video} className={live ? '' : 'hidden-video'} playsInline muted autoPlay aria-label="Your camera" />
        {step === 'loading' && <span className="selfie-wait">{hint}</span>}
        {step === 'checking' && <span className="selfie-wait">Checking…</span>}
        {step === 'failed' && <span className="selfie-wait">Not yet</span>}
      </div>
      {live && (
        <>
          <p className="selfie-prompt" aria-live="polite">{hint}</p>
          <ol className="selfie-steps" aria-label="Steps">
            <li className={step === 'action' ? 'done' : 'on'} />
            {actions.map((a, i) => <li key={a} className={step === 'action' ? (i < index ? 'done' : i === index ? 'on' : '') : ''} />)}
          </ol>
        </>
      )}
      {step === 'failed' && problem && <p className="selfie-note" role="alert">{problem}</p>}
      {step === 'failed' && <button type="button" className="btn span" onClick={() => void begin()}>Try again</button>}
    </div>
  )
}

// placement says whether the face fits the circle: centred, and filling
// enough of it (landmarks are 0 to 1 across the frame).
function placement(points: { x: number; y: number }[]): 'ok' | 'far' | 'near' | 'off' {
  let minX = 1, maxX = 0, minY = 1, maxY = 0
  for (const p of points) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y) }
  const w = maxX - minX, cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
  if (w < 0.22) return 'far'
  if (w > 0.7) return 'near'
  if (Math.abs(cx - 0.5) > 0.14 || Math.abs(cy - 0.5) > 0.16) return 'off'
  return 'ok'
}

// brightness is the frame's average light, 0 to 255, from a small sample.
const sample = typeof document !== 'undefined' ? document.createElement('canvas') : null
function brightness(v: HTMLVideoElement): number {
  if (!sample) return 255
  sample.width = 32; sample.height = 24
  const g = sample.getContext('2d', { willReadFrequently: true })
  if (!g) return 255
  g.drawImage(v, 0, 0, 32, 24)
  const d = g.getImageData(0, 0, 32, 24).data
  let sum = 0
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
  return sum / (d.length / 4)
}

// snap is a portrait 3:4 JPEG from the middle of the frame, at most 720
// pixels tall, not mirrored, as base64 without its data: prefix.
function snap(v: HTMLVideoElement): string {
  const w = v.videoWidth, h = v.videoHeight
  const cw = Math.min(w, Math.round(h * 3 / 4)), ch = Math.round(cw * 4 / 3)
  const scale = Math.min(1, 720 / ch)
  const c = document.createElement('canvas')
  c.width = Math.round(cw * scale); c.height = Math.round(ch * scale)
  c.getContext('2d')!.drawImage(v, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.88).split(',')[1]
}
