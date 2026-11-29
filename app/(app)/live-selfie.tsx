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

// The notice agreed to before the camera opens; sent to start a selfie and
// kept with it (the API's liveness.ConsentNotice: change both together).
export const SELFIE_CONSENT = 'selfie-notice-2026-11-29'

export type Challenge = { id: string; actions: string[]; expires_at: string }
export type Answer = { challenge_id: string; straight: string; actions: string[]; taken_at: number[]; camera: string; flash: string[] }

const words: Record<string, string> = { smile: 'Now smile', open_mouth: 'Now open your mouth', blink: 'Now blink slowly' }
// Virtual and phone-as-webcam cameras, refused by name. Not a guarantee, a
// first gate: the server's checks are what decide.
const virtualCamera = /obs|virtual|manycam|snap camera|xsplit|droidcam|epoccam|iriun|\bcamo\b|\bndi\b|splitcam|youcam|mmhmm|vcam|chromacam|v4l2loopback|dummy video|unity video capture|e2esoft|camtwist|altercam|webcamoid|fake/i

// The face tracker, loaded once per page and kept: opening the selfie a
// second time doesn't load it again. Loading starts as soon as the selfie
// opens, alongside the camera, not after it.
let trackerLoad: Promise<FaceLandmarker> | null = null
function loadTracker(): Promise<FaceLandmarker> {
  trackerLoad ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
    const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm')
    const make = (delegate: 'GPU' | 'CPU') => FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/mediapipe/face_landmarker.task', delegate },
      outputFaceBlendshapes: true, runningMode: 'VIDEO', numFaces: 2,
    })
    // Some browsers never answer when asked for the GPU: after 8 seconds the
    // CPU is used instead.
    const gpu = make('GPU')
    const late = new Promise<never>((_, no) => setTimeout(() => no(new Error('gpu slow')), 8000))
    return Promise.race([gpu, late]).catch(() => make('CPU'))
  })()
  trackerLoad.catch(() => { trackerLoad = null }) // a failed load is tried again next time
  return trackerLoad
}

type Step = 'loading' | 'align' | 'straight' | 'action' | 'checking' | 'passed' | 'failed'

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
  const [seeing, setSeeing] = useState(false) // the camera is showing, while the rest gets ready
  const [hint, setHint] = useState('Opening your camera…')
  const [index, setIndex] = useState(0)
  const [actions, setActions] = useState<string[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [flash, setFlash] = useState<'' | 'warm' | 'cool'>('') // the screen's flash, for the reflection check
  // Whether the camera failed (no tips about light) or the check did, and
  // whether the day's tries are used up (nothing to try again).
  const [cameraTrouble, setCameraTrouble] = useState(false)
  const [usedUp, setUsedUp] = useState(false)
  const [shots, setShots] = useState(0) // photos taken: fills the ring, flashes the circle

  const stop = useCallback(() => {
    run.current++
    cancelAnimationFrame(frame.current)
    stream.current?.getTracks().forEach(t => t.stop())
    stream.current = null
  }, [])

  const begin = useCallback(async () => {
    stop()
    const mine = ++run.current
    setStep('loading'); setProblem(null); setSeeing(false); setIndex(0); setShots(0); setHint('Opening your camera…')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocamera')
      const ready = loadTracker() // in parallel with the camera
      ready.catch(() => {})
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      stream.current = s
      const track = s.getVideoTracks()[0]
      // The label the stream gives, and the one the device list gives for
      // its id: a virtual camera is refused by either name (the server
      // checks the label again).
      const settings = track?.getSettings?.() ?? {}
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[])
      const named = devices.find(d => d.deviceId && d.deviceId === settings.deviceId)?.label ?? ''
      if (!track || virtualCamera.test(track.label) || virtualCamera.test(named)) throw new Error('virtual')
      // The person sees themselves at once, while the tracker finishes
      // loading and the server sets the prompts.
      const v = video.current!
      v.srcObject = s
      v.play().catch(() => {})
      setSeeing(true)
      setHint('Getting ready…')
      const slow = setTimeout(() => { if (run.current === mine) setHint('Still getting ready… the first time takes a moment.') }, 6000)
      const gaveUp = new Promise<never>((_, no) => setTimeout(() => no(new Error('We couldn’t get the selfie ready. Check your connection, then try again.')), 45000))
      // The prompts' two minutes start only once the tracker is ready, not
      // while it is still loading.
      const both = ready.then(async t => [t, await start()] as const)
      const [t, challenge] = await Promise.race([both, gaveUp]).finally(() => clearTimeout(slow))
      tracker.current = t
      if (run.current !== mine) return
      setActions(challenge.actions)
      track_(mine, challenge, track.label || 'camera')
    } catch (e) {
      const err = e as Error
      if ((e as { type?: string })?.type === 'TooMany') {
        setStep('failed'); setCameraTrouble(true); setUsedUp(true); setProblem(err.message); stop(); return
      }
      const name = err?.name === 'NotAllowedError' || err?.name === 'SecurityError' ? 'denied'
        : err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError' ? 'nocamera'
        : err?.name === 'NotReadableError' || err?.name === 'AbortError' ? 'busy'
        : err?.message
      const camera = ['denied', 'nocamera', 'busy', 'virtual'].includes(name)
      setStep('failed')
      setCameraTrouble(camera)
      setProblem(name === 'denied' ? 'Camera access is off for Zome. Turn it on in your browser’s settings for this site, then try again.'
        : name === 'virtual' ? 'Use your device’s own camera, not a virtual one, then try again.'
        : name === 'nocamera' ? 'We couldn’t find a camera here. Use a phone, or a computer with a camera, then try again.'
        : name === 'busy' ? 'Another app is using your camera. Close it, then try again.'
        : e instanceof Error && e.message && !/^[a-z]+$/.test(e.message) && !/^[A-Z][a-z]+Error\b|device|constraint/i.test(e.message) ? e.message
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
        setStep('failed'); setCameraTrouble(false); setProblem('That took a little too long. Try again.'); stop(); return
      }
      const now = performance.now()
      if (v.readyState >= 2 && now !== lastTs) {
        lastTs = now
        let r: ReturnType<FaceLandmarker['detectForVideo']>
        try { r = tracker.current!.detectForVideo(v, now) } catch {
          trackerLoad = null; tracker.current = null
          setStep('failed'); setCameraTrouble(false); setProblem('The selfie stopped working. Please try again.'); stop(); return
        }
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

        // Light first: in the dark the tracker finds no face at all, and
        // "put your face in the circle" would be the wrong advice.
        if (light < 45) setHint('It’s too dark. Find more light')
        else if (faces === 0) setHint('Put your face in the circle')
        else if (faces > 1) setHint('Only you in the picture, please')
        else if (fit === 'far') setHint('Come a little closer')
        else if (fit === 'near') setHint('Move back a little')
        else if (fit === 'off') setHint('Centre your face in the circle')
        else if (light < 60) setHint('A little more light, please')
        else if (phase === 'align' || phase === 'straight') {
          const neutral = smile < 0.25 && jaw < 0.12 && blink < 0.35
          if (!neutral) { setHint('Keep a straight face'); steadySince = 0 }
          else {
            if (phase === 'align') { phase = 'straight'; setStep('straight') }
            setHint('Hold still')
            steadySince ||= now
            if (now - steadySince > 900) {
              shots.straight = snap(v, r.faceLandmarks[0]); shots.taken.push(Date.now()); lastShot = now; setShots(n => n + 1)
              phase = 0; setIndex(0); setStep('action'); setHint(words[challenge.actions[0]] ?? '')
            }
          }
        } else if (typeof phase === 'number' && now - lastShot > 700) {
          const want = challenge.actions[phase]
          const seen = want === 'smile' ? smile > 0.6 : want === 'open_mouth' ? jaw > 0.45 : blink > 0.6
          setHint(words[want] ?? '')
          if (seen) {
            shots.actions.push(snap(v)); shots.taken.push(Date.now()); lastShot = now; setShots(n => n + 1)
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

  // flashCheck lights the screen warm, then cool, and takes a small crop of
  // the face under each: a face in front of the screen reflects it, a video
  // on another screen doesn't (the server measures it). If the face barely
  // changed, it flashes once more, longer.
  const flashCheck = async (): Promise<string[]> => {
    const v = video.current
    if (!v || !tracker.current) return []
    const pause = (ms: number) => new Promise(r => setTimeout(r, ms))
    const grab = () => faceCrop(v, tracker.current!.detectForVideo(v, performance.now()).faceLandmarks[0])
    let out: string[] = []
    for (const wait of [320, 560]) {
      setFlash('warm'); await pause(wait); const warm = grab()
      setFlash('cool'); await pause(wait); const cool = grab()
      setFlash('')
      out = [warm.jpeg, cool.jpeg]
      if (cool.balance - warm.balance >= 0.012) break
      await pause(250)
    }
    return out
  }

  const finish = async (mine: number, challenge: Challenge, shots: { straight?: string; actions: string[]; taken: number[] }, camera: string) => {
    cancelAnimationFrame(frame.current)
    setStep('checking'); setHint('Checking…')
    let flashShots: string[] = []
    try { flashShots = await flashCheck() } catch { setFlash('') }
    stop()
    try {
      // A dropped connection sends the same photos again, twice at most: the
      // server gives back the first copy's answer if it got there, and
      // never asks Dojah twice for one selfie.
      const answer: Answer = { challenge_id: challenge.id, straight: shots.straight!, actions: shots.actions, taken_at: shots.taken, camera, flash: flashShots }
      for (let tries = 1; ; tries++) {
        try { await submit(answer); break } catch (e) {
          const err = e as { status?: number; type?: string }
          const dropped = err?.status === 0 || err?.status === 502 || err?.status === 503 || err?.status === 504 || err?.type === 'Timeout' || err?.type === 'Offline' || err?.type === 'Unavailable'
          if (!dropped || tries > 2 || run.current > mine + 1) throw e
          setHint('Connection dropped. Trying again…')
          await new Promise(r => setTimeout(r, 2500 * tries))
          setHint('Checking…')
        }
      }
      if (run.current > mine + 1) return
      // A beat to see it worked: the ring closes green and a tick draws.
      setStep('passed')
      setTimeout(onDone, reducedMotion() ? 0 : 1300)
    } catch (e) {
      if (run.current > mine + 1) return
      setStep('failed')
      const usedUpNow = (e as { type?: string })?.type === 'TooMany'
      setCameraTrouble(usedUpNow)
      setUsedUp(usedUpNow)
      setProblem((e as Error)?.message || 'That didn’t work this time. Please try again.')
    }
  }

  // The camera opens only once the person has agreed to the notice.
  const [agreed, setAgreed] = useState(false)
  useEffect(() => { if (!agreed) return; void begin(); return stop }, [agreed, begin, stop])
  // The tracker is shared by every selfie on the page (loadTracker): it is
  // never closed here, or the next selfie would get a dead one.

  const live = step === 'align' || step === 'straight' || step === 'action'
  const total = 1 + Math.max(actions.length, 2)
  // The ring: a turning quarter while waiting, filling a step at a time while
  // live, closed when it passed, empty when it didn't.
  const offset = step === 'passed' ? 0 : live ? 100 - (shots / total) * 100 : step === 'failed' ? 100 : 74
  if (!agreed) return (
    <div className="live-selfie selfie-consent">
      <p className="selfie-consent-lead">Before your camera opens</p>
      <ul className="selfie-consent-list">
        <li>We’ll take a few photos of your face while you follow the prompts, and match one to the photo on your NIN or BVN record, through our identity partner, to confirm it’s you.</li>
        <li>We keep the one straight-on photo that matched, encrypted, until five years after your account closes, as the law requires of money services. The other photos are deleted as soon as the check ends.</li>
        <li>Nothing is recorded until you start.</li>
      </ul>
      <p className="small">More in our <a className="link" href="/privacy" target="_blank" rel="noopener noreferrer">privacy policy</a>.</p>
      <button type="button" className="btn" onClick={() => setAgreed(true)}>I agree, start</button>
    </div>
  )
  return (
    <div className="live-selfie">
      {flash && <div className={`flash-screen ${flash}`} aria-hidden="true" />}
      <div className={`selfie-stage ${step}`}>
        <svg className="selfie-ring" viewBox="0 0 120 120" aria-hidden="true">
          <circle className="track" cx="60" cy="60" r="58" pathLength={100} />
          <circle className={`arc${offset >= 100 ? ' empty' : ''}`} cx="60" cy="60" r="58" pathLength={100} strokeDasharray="100" strokeDashoffset={offset} />
        </svg>
        <div className={`selfie-cam ${live ? 'live' : step}`}>
          <video ref={video} className={live || (step === 'loading' && seeing) ? '' : 'hidden-video'} playsInline muted autoPlay aria-label="Your camera" />
          {(step === 'loading' || step === 'checking') && <span className={`selfie-wait${step === 'loading' && seeing ? ' over' : ''}`}>{hint}</span>}
          {step === 'failed' && <FaceDoodle />}
          {step === 'passed' && (
            <svg className="selfie-tick" viewBox="0 0 48 48" aria-hidden="true"><path d="M14 25l7 7 14-15" pathLength={1} /></svg>
          )}
          {live && shots > 0 && <span key={shots} className="selfie-flash" aria-hidden="true" />}
        </div>
      </div>
      {live && (
        <>
          <p key={hint} className="selfie-prompt" aria-live="polite">{hint}</p>
          <ol className="selfie-steps" aria-label="Steps">
            <li className={step === 'action' ? 'done' : 'on'} />
            {actions.map((a, i) => <li key={a} className={step === 'action' ? (i < index ? 'done' : i === index ? 'on' : '') : ''} />)}
          </ol>
        </>
      )}
      {step === 'passed' && <p className="selfie-prompt done" role="status">That’s you. All set.</p>}
      {step === 'failed' && (
        <div className="selfie-again">
          <h3>{usedUp ? 'That’s today’s tries' : cameraTrouble ? 'We need your camera' : 'Let’s try that once more'}</h3>
          {problem && <p className="selfie-note" role="alert">{problem}</p>}
          {!cameraTrouble && (
            <ul className="selfie-chips" aria-label="Tips">
              <li><SunIcon />Good light</li>
              <li><PersonIcon />Just you</li>
              <li><StillIcon />Hold still</li>
            </ul>
          )}
          {!usedUp && <button type="button" className="btn span retry" onClick={() => void begin()}><RetryIcon />Try again</button>}
        </div>
      )}
    </div>
  )
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// A friendly face for "not yet": it blinks, so it never reads as an error.
function FaceDoodle() {
  return (
    <svg className="face-doodle" viewBox="0 0 96 96" aria-hidden="true">
      <circle className="head" cx="48" cy="48" r="30" />
      <g className="eyes"><circle cx="38" cy="44" r="2.6" /><circle cx="58" cy="44" r="2.6" /></g>
      <path className="mouth" d="M38 58c3 3 6.5 4 10 4s7-1 10-4" />
    </svg>
  )
}

const SunIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" /></svg>
)
const PersonIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1.2-3.6 4-5.5 7-5.5s5.8 1.9 7 5.5" /></svg>
)
const StillIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="3" width="10" height="18" rx="2.5" /><path d="M11 18h2" /></svg>
)
const RetryIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v4h-4" /></svg>
)

// placement says whether the face fits the circle: centred, and filling
// enough of it (landmarks are 0 to 1 across the frame).
function placement(points: { x: number; y: number }[]): 'ok' | 'far' | 'near' | 'off' {
  let minX = 1, maxX = 0, minY = 1, maxY = 0
  for (const p of points) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y) }
  const w = maxX - minX, cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
  // About a third to a half of the frame: liveness reads a face better with
  // some of the room around it (29 November 2026: the same face scored 77.7
  // at 58% of the photo and 0 at 72%).
  if (w < 0.25) return 'far'
  if (w > 0.5) return 'near'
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

// snap is a square around the face the tracker sees: about twice the face's
// size, centred on it, at most 1024 pixels, not mirrored, as a JPEG in base64
// without its data: prefix. Around the face, not the whole frame: liveness
// reads a face best with some of the room around it (it scored 77.7 to 100
// at about half the photo, 0 at three quarters), and the far background can
// hold another face (a photo on the wall: "two faces", 29 November 2026).
function snap(v: HTMLVideoElement, face?: { x: number; y: number }[]): string {
  const w = v.videoWidth, h = v.videoHeight
  let side = Math.min(w, h), sx = (w - side) / 2, sy = (h - side) / 2
  if (face?.length) {
    let minX = 1, maxX = 0, minY = 1, maxY = 0
    for (const p of face) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y) }
    const fw = (maxX - minX) * w, fh = (maxY - minY) * h
    side = Math.min(w, h, Math.round(Math.max(fw, fh) * 2.1))
    const cx = (minX + maxX) / 2 * w, cy = (minY + maxY) / 2 * h
    sx = Math.min(Math.max(0, cx - side / 2), w - side)
    sy = Math.min(Math.max(0, cy - side / 2), h - side)
  }
  // 800 pixels at 0.85: plenty for a face match, and about half the upload
  // of 1024 at 0.92 on a slow phone connection.
  const out = Math.min(800, Math.round(side))
  const c = document.createElement('canvas')
  c.width = out; c.height = out
  c.getContext('2d')!.drawImage(v, sx, sy, side, side, 0, 0, out, out)
  return c.toDataURL('image/jpeg', 0.85).split(',')[1]
}

// faceCrop is a small square of the face, its colour read over the middle
// half as (blue - red) / (red + green + blue), as the server reads it, and
// the crop as a JPEG in base64.
function faceCrop(v: HTMLVideoElement, face?: { x: number; y: number }[]): { jpeg: string; balance: number } {
  const w = v.videoWidth, h = v.videoHeight
  let side = Math.min(w, h) / 2, sx = (w - side) / 2, sy = (h - side) / 2
  if (face?.length) {
    let minX = 1, maxX = 0, minY = 1, maxY = 0
    for (const p of face) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y) }
    side = Math.max(32, Math.min(w, h, Math.max((maxX - minX) * w, (maxY - minY) * h)))
    sx = Math.min(Math.max(0, (minX + maxX) / 2 * w - side / 2), w - side)
    sy = Math.min(Math.max(0, (minY + maxY) / 2 * h - side / 2), h - side)
  }
  const c = document.createElement('canvas')
  c.width = 160; c.height = 160
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(v, sx, sy, side, side, 0, 0, 160, 160)
  const d = g.getImageData(40, 40, 80, 80).data
  let r = 0, gr = 0, b = 0
  for (let i = 0; i < d.length; i += 4) { r += d[i]; gr += d[i + 1]; b += d[i + 2] }
  const total = r + gr + b
  return { jpeg: c.toDataURL('image/jpeg', 0.9).split(',')[1], balance: total ? (b - r) / total : 0 }
}
