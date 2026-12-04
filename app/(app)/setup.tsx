'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { call, Refused } from '@/lib/client'
import { BvnSheet } from './bvn'
import { LinkSheet } from './link'
import { Sheet } from './sheet'
import { OutcomeSheet } from './outcome'
import { Working } from './working'
import { LiveSelfie, type Answer, type Challenge, SELFIE_CONSENT } from './live-selfie'

// The set-up steps the web can do, in the app's words (IdentityScenes,
// ProfileChecklistView), through the app's own routes: /v1/me/nin,
// /v1/me/selfie, /v1/me/phone/code and /confirm, /v1/me/next-of-kin.

export const onTheWeb = new Set(['bvn', 'nin', 'selfie', 'phone', 'next_of_kin', 'bank_account'])
// The ID service (or our account with it) can't answer: said in a sheet of
// its own, with a retry, not under the field (it isn't the person's to fix).
export const unreachable = (e: unknown) => e instanceof Refused && e.type === 'Unavailable'
const words = (e: unknown) => !(e instanceof Refused) ? 'That didn’t work this time. Please try again.'
  : e.status === 404 ? 'This isn’t available right now. Try again later.' : e.message

type Done = (t: string) => void

function Digits({ id, value, set, length, onEnter }: { id: string; value: string; set: (v: string) => void; length: number; onEnter: () => void }) {
  return (
    <div className="code-boxes">
      <input id={id} inputMode="numeric" autoComplete="one-time-code" maxLength={length} value={value} autoFocus
        onChange={e => set(e.target.value.replace(/\D/g, '').slice(0, length))} onKeyDown={e => { if (e.key === 'Enter') onEnter() }} />
      {Array.from({ length }, (_, i) => <span key={i} aria-hidden="true" className={`box${i === value.length ? ' next' : ''}`}>{value[i] ?? ''}</span>)}
    </div>
  )
}

// NinSheet confirms a NIN (NIN first, ADR-0027). A clear name match is
// confirmed at once. A name that differs asks for a selfie straight away
// (202, status "selfie"; owner, 4 December 2026): a face that matches the NIN
// photo confirms it under the NIN's name, and only one that doesn't waits for
// a person at Zome (status "review"). If Zome has no name for the person yet,
// it asks for one, to match against the record. Either way the account takes
// the name on the NIN, and the sheet says so.
type NinResult = { status: 'verified' | 'review' | 'selfie'; message?: string; full_name?: string }
export function NinSheet({ onClose, onDone }: { onClose: () => void; onDone: Done }) {
  const router = useRouter()
  const [nin, setNin] = useState('')
  const [name, setName] = useState('')
  const [askName, setAskName] = useState(false)
  const [review, setReview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [selfieNext, setSelfieNext] = useState(false)
  const [down, setDown] = useState<string | null>(null)
  const [needsFace, setNeedsFace] = useState(false)
  const [faceDone, setFaceDone] = useState(false)
  const [fullName, setFullName] = useState('')
  const nameOk = !askName || name.trim().split(/\s+/).length >= 2
  const go = async () => {
    if (nin.length !== 11) { setProblem('Enter all 11 digits.'); return }
    if (!nameOk) { setProblem('Enter your first and last name.'); return }
    setBusy(true); setProblem(null)
    try {
      const r = await call<NinResult>('me/nin', 'POST', askName ? { nin, name: name.trim() } : { nin })
      router.refresh()
      if (r.status === 'review') { setReview(r.message || 'We’re checking the name on your NIN. We’ll email you.'); return }
      if (r.status === 'selfie') { setNeedsFace(true); return }
      setFullName(r.full_name ?? '')
      setDone(true)
    } catch (e) {
      if (e instanceof Refused && e.type === 'NameNeeded') { setAskName(true); setProblem(null) }
      else if (unreachable(e)) setDown(words(e))
      else setProblem(words(e))
    } finally { setBusy(false) }
  }
  // The selfie comes before the BVN (owner, 3 December 2026): with it, a BVN
  // that matches the NIN is added at once, for one lookup.
  if (selfieNext) return <SelfieSheet onClose={onClose} onDone={onDone} thenBvn />
  const renamed = fullName ? `Your name on Zome is now ${fullName}, as on your NIN. ` : ''
  if (review) return (
    <Sheet eyebrow="Your NIN" title="We’re checking it" lede={review} onClose={onClose}
      foot={<button type="button" className="btn" onClick={onClose}>Done</button>}>
      <p className="small">You don’t need to do anything else. Once it’s confirmed, payments unlock.</p>
    </Sheet>
  )
  if (done && faceDone) return <OutcomeSheet kind="done" eyebrow="Set up" title="NIN confirmed" text={`${renamed}Payments are unlocked, and your selfie is done too.`}
    onClose={onClose} primary={{ label: 'Done', onClick: onClose }} />
  if (done) return <OutcomeSheet kind="done" eyebrow="Set up" title="NIN confirmed" text={`${renamed}Payments are unlocked. Next, a quick selfie to confirm it’s you, then your BVN.`}
    onClose={onClose} primary={{ label: 'Take selfie', onClick: () => setSelfieNext(true) }} secondary={{ label: 'Later', onClick: onClose }} />
  if (needsFace) return <NinFaceSheet onClose={onClose}
    onVerified={name => { setFullName(name); setFaceDone(true); setDone(true); router.refresh() }}
    onReview={message => { setReview(message); router.refresh() }} />
  if (down) return <OutcomeSheet kind="problem" eyebrow="Confirm your NIN" title="We can’t reach the ID service" text={down}
    onClose={onClose} primary={{ label: 'Try again', onClick: () => { setDown(null); go() } }} secondary={{ label: 'Close', onClick: onClose }} />
  return (
    <Sheet eyebrow="Set up" title="Confirm your NIN" lede="It’s on your NIN slip or the NIMC app. Can’t find it? Dial *346#." onClose={onClose}
      foot={<><button type="button" className="btn soft" onClick={onClose}>Cancel</button><button type="button" className="btn" disabled={busy || nin.length !== 11 || !nameOk} onClick={go}>{busy ? 'Checking…' : 'Continue'}</button></>}>
      <label className="label" htmlFor="nin">National Identification Number</label>
      <input id="nin" className="field mono big-digits" inputMode="numeric" autoComplete="off" maxLength={11} autoFocus placeholder="12345678901" value={nin}
        onChange={e => { setProblem(null); setNin(e.target.value.replace(/\D/g, '').slice(0, 11)) }} onKeyDown={e => { if (e.key === 'Enter') go() }} />
      <p className="small">{nin.length} of 11 digits</p>
      {busy && <Working steps={[{ at: 0, text: 'Checking your NIN…' }, { at: 4000, text: 'Matching your details with the record…' }, { at: 11000, text: 'Almost there. The ID service can be slow.' }]} />}
      {askName && <div className="field-row">
        <label className="label" htmlFor="nin-name">Your first and last name</label>
        <input id="nin-name" className="field" autoComplete="name" autoFocus placeholder="As it is on your NIN" value={name}
          onChange={e => { setProblem(null); setName(e.target.value.slice(0, 120)) }} onKeyDown={e => { if (e.key === 'Enter') go() }} />
      </div>}
      {problem && <p className="err" role="alert">{problem}</p>}
    </Sheet>
  )
}

// NinFaceSheet is the selfie that settles a NIN whose name differs from the
// one on Zome: matched to the NIN photo, it confirms the NIN at once.
function NinFaceSheet({ onClose, onVerified, onReview }: { onClose: () => void; onVerified: (name: string) => void; onReview: (message: string) => void }) {
  const result = useRef<NinResult | null>(null)
  const start = useCallback(() => call<Challenge>('me/nin/selfie/challenge', 'POST', { consent: SELFIE_CONSENT }), [])
  const submit = useCallback(async (a: Answer) => { result.current = await call<NinResult>('me/nin/confirm', 'POST', a) }, [])
  const finished = () => {
    const r = result.current
    if (r?.status === 'review') onReview(r.message || 'A person at Zome will check your NIN. We’ll email you.')
    else onVerified(r?.full_name ?? '')
  }
  return (
    <Sheet eyebrow="Confirm your NIN" title="Take a quick selfie" centred onClose={onClose}
      lede="The name on your NIN is different from the one on Zome, so we’ll match your face to your NIN photo instead. This also counts as your selfie step.">
      <LiveSelfie start={start} submit={submit} onDone={finished} />
    </Sheet>
  )
}

function PhoneSheet({ onClose, onDone }: { onClose: () => void; onDone: Done }) {
  const router = useRouter()
  const [step, setStep] = useState<'number' | 'code'>('number')
  const [phone, setPhone] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const send = async (channel: 'whatsapp') => {
    setBusy(true); setProblem(null)
    try { const r = await call<{ phone: string }>('me/phone/code', 'POST', { phone, channel }); setSentTo(r.phone); setCode(''); setStep('code') }
    catch (e) { setProblem(words(e)) } finally { setBusy(false) }
  }
  const confirm = async () => {
    if (code.length !== 6) return
    setBusy(true); setProblem(null)
    try { await call('me/phone/confirm', 'POST', { code }); router.refresh(); setDone(true) }
    catch (e) { setProblem(words(e)); setCode('') } finally { setBusy(false) }
  }
  if (done) return <OutcomeSheet kind="done" eyebrow="Set up" title="Phone number confirmed" text="We’ll use it to reach you about your account and your money."
    onClose={onClose} primary={{ label: 'Done', onClick: onClose }} />
  if (step === 'code') return (
    <Sheet eyebrow="Phone number" title="Enter the code" lede={`We sent it by WhatsApp to ${sentTo}.`} onClose={onClose}
      foot={<><button type="button" className="btn soft" disabled={busy} onClick={() => { setProblem(null); setStep('number') }}>Didn’t get it?</button><button type="button" className="btn" disabled={busy || code.length !== 6} onClick={confirm}>{busy ? 'Checking…' : 'Continue'}</button></>}>
      <label className="sr" htmlFor="phone-code">Code</label>
      <Digits id="phone-code" value={code} set={v => { setProblem(null); setCode(v) }} length={6} onEnter={confirm} />
      {busy && <Working steps={[{ at: 0, text: 'Checking your code…' }]} />}
      {problem && <p className="err" role="alert">{problem}</p>}
    </Sheet>
  )
  return (
    <Sheet eyebrow="Set up" title="What’s your number?" lede="We’ll send a quick code by WhatsApp to make sure it’s yours." onClose={onClose}
      foot={<button type="button" className="btn span" disabled={busy || phone.replace(/\D/g, '').length < 10} onClick={() => send('whatsapp')}>{busy ? 'Sending…' : 'Send code by WhatsApp'}</button>}>
      <label className="label" htmlFor="phone">Phone number</label>
      <input id="phone" className="field mono" type="tel" inputMode="tel" autoComplete="tel" autoFocus placeholder="0803 123 4567" value={phone}
        onChange={e => { setProblem(null); setPhone(e.target.value.replace(/[^\d+ ]/g, '').slice(0, 16)) }} />
      {busy && <Working steps={[{ at: 0, text: 'Sending your code…' }, { at: 6000, text: 'Still sending. It can take up to a minute.' }]} />}
      {problem && <p className="err" role="alert">{problem}</p>}
    </Sheet>
  )
}

/** The photo at 720 pixels on its longer side, as JPEG, as the app sends it. */
// SelfieSheet is the active liveness check (LiveSelfie): a straight face,
// then the server's two prompts, then the match to the BVN or NIN photo.
function SelfieSheet({ onClose, onDone, thenBvn }: { onClose: () => void; onDone: Done; thenBvn?: boolean }) {
  const router = useRouter()
  // Refusals in plain words: never a bare "not found" from the door. The
  // API's own refusals pass through whole, so the selfie can tell them apart.
  const plain = (e: unknown) => e instanceof Refused && e.status !== 404 ? e : new Error(words(e))
  const start = useCallback(() => call<Challenge>('me/selfie/challenge', 'POST', { consent: SELFIE_CONSENT }).catch(e => { throw plain(e) }), [])
  const submit = useCallback(async (a: Answer) => { await call('me/selfie', 'POST', a).catch(e => { throw plain(e) }) }, [])
  const [done, setDone] = useState(false)
  const [bvnNext, setBvnNext] = useState(false)
  if (bvnNext) return <BvnSheet onClose={onClose} onDone={onDone} />
  if (done && thenBvn) return <OutcomeSheet kind="done" eyebrow="Set up" title="Selfie matched"
    text="Thanks for confirming it’s really you. Add your BVN next to hold more and pay any bank account."
    onClose={onClose} primary={{ label: 'Add BVN', onClick: () => setBvnNext(true) }} secondary={{ label: 'Later', onClick: onClose }} />
  if (done) return <OutcomeSheet kind="done" eyebrow="Set up" title="Selfie matched" text="Thanks for confirming it’s really you."
    onClose={onClose} primary={{ label: 'Done', onClick: onClose }} />
  return (
    <Sheet eyebrow="Set up" title="Take a selfie" onClose={onClose} centred>
      <LiveSelfie start={start} submit={submit} onDone={() => { router.refresh(); setDone(true) }} />
    </Sheet>
  )
}

function KinSheet({ onClose, onDone }: { onClose: () => void; onDone: Done }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [rel, setRel] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    call<{ full_name: string; relationship: string; phone: string }>('me/next-of-kin')
      .then(k => { setName(k.full_name); setRel(k.relationship); setPhone(k.phone) }, () => {})
  }, [])
  const ready = name.trim() && rel.trim() && phone.replace(/\D/g, '').length >= 10
  const save = async () => {
    setBusy(true); setProblem(null)
    try { await call('me/next-of-kin', 'PUT', { full_name: name.trim(), relationship: rel.trim(), phone: phone.trim() }); router.refresh(); onClose(); onDone('Next of kin saved') }
    catch (e) { setProblem(words(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet eyebrow="Set up" title="Next of kin" lede="Someone we can reach about your account and your Care Purse if we can’t reach you." onClose={onClose}
      foot={<><button type="button" className="btn soft" onClick={onClose}>Cancel</button><button type="button" className="btn" disabled={busy || !ready} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <div className="field-row"><label className="label" htmlFor="kin-name">Full name</label>
        <input id="kin-name" className="field" autoComplete="off" autoFocus value={name} onChange={e => setName(e.target.value)} /></div>
      <div className="field-row"><label className="label" htmlFor="kin-rel">Relationship</label>
        <input id="kin-rel" className="field" autoComplete="off" placeholder="Sister, husband, friend" value={rel} onChange={e => setRel(e.target.value)} /></div>
      <div className="field-row"><label className="label" htmlFor="kin-phone">Phone</label>
        <input id="kin-phone" className="field mono" type="tel" inputMode="tel" autoComplete="off" placeholder="0803 123 4567" value={phone} onChange={e => setPhone(e.target.value.replace(/[^\d+ ]/g, '').slice(0, 16))} /></div>
      {problem && <p className="err" role="alert">{problem}</p>}
    </Sheet>
  )
}

/** The sheet for one set-up step. */
export function SetupSheet({ step, onClose, onDone }: { step: string; onClose: () => void; onDone: Done }) {
  switch (step) {
    case 'bvn': return <BvnSheet onClose={onClose} onDone={onDone} />
    case 'nin': return <NinSheet onClose={onClose} onDone={onDone} />
    case 'phone': return <PhoneSheet onClose={onClose} onDone={onDone} />
    case 'selfie': return <SelfieSheet onClose={onClose} onDone={onDone} />
    case 'next_of_kin': return <KinSheet onClose={onClose} onDone={onDone} />
    case 'bank_account': return <LinkSheet onClose={onClose} onDone={onDone} />
    default: return null
  }
}
