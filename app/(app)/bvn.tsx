'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { call, Refused } from '@/lib/client'
import { Sheet } from './sheet'
import { OutcomeSheet } from './outcome'
import { unreachable } from './setup'
import { Working } from './working'

// Adding a BVN: the eleven digits, then the code sent by SMS to the phone the
// bank has for it (ADR-0052 §16), then the name from the record. Nothing
// from the record is shown before the code is right (owner, 30 November
// 2026): whoever types someone else's BVN learns only where the code went.

type Rec = { phone: string; confirmation: string }
const words = (e: unknown) => !(e instanceof Refused) ? 'That didn’t work this time. Please try again.'
  // The API answers a bare 404 when identity checks are switched off.
  : e.status === 404 ? 'Adding a BVN isn’t available right now. Try again later.' : e.message

export function BvnSheet({ onClose, onDone }: { onClose: () => void; onDone: (t: string) => void }) {
  const router = useRouter()
  const [step, setStep] = useState<'number' | 'code'>('number')
  const [bvn, setBvn] = useState('')
  const [rec, setRec] = useState<Rec | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  // What the wait is for: the record, then the code on its way.
  const [stage, setStage] = useState<'finding' | 'sending' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null) // the name on the record
  const [down, setDown] = useState<{ text: string; retry: () => void } | null>(null)

  const lookUp = async () => {
    if (bvn.length !== 11) { setProblem('Enter all 11 digits.'); return }
    setBusy(true); setProblem(null); setStage('finding')
    let found: Rec
    try { found = await call<Rec>('me/bvn', 'POST', { bvn }) }
    catch (e) { if (unreachable(e)) setDown({ text: words(e), retry: lookUp }); else setProblem(words(e)); setBusy(false); setStage(null); return }
    setRec(found)
    await sendCode(found)
    setStage(null)
  }
  // The code by SMS to the phone the bank has, straight after the lookup.
  // "Send a new code" sends another, without looking the BVN up again.
  const sendCode = async (r = rec) => {
    if (!r) return
    setBusy(true); setProblem(null); setStage('sending')
    try {
      const sent = await call<{ confirmation: string }>('me/bvn/code', 'POST', { confirmation: r.confirmation })
      setRec({ ...r, confirmation: sent.confirmation }); setCode(''); setStep('code')
    } catch (e) {
      if (e instanceof Refused && e.type === 'ConfirmationExpired') { setStep('number'); setRec(null) }
      if (unreachable(e)) setDown({ text: words(e), retry: () => sendCode(r) }); else setProblem(words(e))
    } finally { setBusy(false); setStage(null) }
  }
  const confirm = async () => {
    if (!rec || code.length !== 6) return
    setBusy(true); setProblem(null)
    try {
      const r = await call<{ full_name?: string }>('me/bvn/confirm', 'POST', { confirmation: rec.confirmation, code })
      router.refresh(); setDone(r.full_name ?? '')
    } catch (e) {
      if (e instanceof Refused && e.type === 'ConfirmationExpired') { setStep('number'); setRec(null) }
      // Unreachable keeps the code typed, so "Try again" can send it again.
      if (unreachable(e)) setDown({ text: words(e), retry: confirm }); else { setProblem(words(e)); setCode('') }
    } finally { setBusy(false) }
  }

  if (done !== null) return <OutcomeSheet kind="done" eyebrow="Set up" title="BVN added"
    text={`${done ? `Confirmed for ${done}. ` : ''}You can now hold more in Care Purse and pay any bank account.`}
    onClose={onClose} primary={{ label: 'Done', onClick: onClose }} />
  if (down) return <OutcomeSheet kind="problem" eyebrow="Add your BVN" title="We can’t reach the ID service" text={down.text}
    onClose={onClose} primary={{ label: 'Try again', onClick: () => { const r = down.retry; setDown(null); r() } }} secondary={{ label: 'Close', onClick: onClose }} />
  if (step === 'code' && rec) return (
    <Sheet eyebrow="Add your BVN" title="Enter the code" onClose={onClose}
      foot={<><button type="button" className="btn soft" disabled={busy} onClick={() => sendCode()}>Send a new code</button><button type="button" className="btn" disabled={busy || code.length !== 6} onClick={confirm}>{busy ? 'Checking…' : 'Continue'}</button></>}>
      <div className="sms-notice">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9.5h8M8 12.5h5" /></svg>
        <p>We sent a 6-digit code by SMS to <b className="mono">{rec.phone}</b>, the number your bank has for this BVN. It works for 10 minutes. <span>No longer your number? Update it with your bank first.</span></p>
      </div>
      <label className="sr" htmlFor="bvn-code">Code</label>
      <div className="code-boxes">
        <input id="bvn-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} autoFocus
          onChange={e => { setProblem(null); setCode(e.target.value.replace(/\D/g, '').slice(0, 6)) }} onKeyDown={e => { if (e.key === 'Enter') confirm() }} />
        {Array.from({ length: 6 }, (_, i) => <span key={i} aria-hidden="true" className={`box${i === code.length ? ' next' : ''}`}>{code[i] ?? ''}</span>)}
      </div>
      {stage === 'sending' && <Working steps={[{ at: 0, text: `Sending a new code to ${rec.phone}…` }, { at: 8000, text: 'Still sending. Text messages can take up to a minute.' }]} />}
      {busy && stage === null && <Working steps={[{ at: 0, text: 'Checking your code…' }, { at: 6000, text: 'Adding your BVN…' }]} />}
      {problem && <p className="err" role="alert">{problem}</p>}
    </Sheet>
  )
  return (
    <Sheet eyebrow="Set up" title="Add your BVN" lede="We’ll send a code by SMS to the phone number your bank has for it, to confirm it’s really you. Can’t remember your BVN? Dial *565*0#." onClose={onClose}
      foot={<><button type="button" className="btn soft" onClick={onClose}>Cancel</button><button type="button" className="btn" disabled={busy || bvn.length !== 11} onClick={lookUp}>{stage === 'sending' ? 'Sending code…' : busy ? 'Checking…' : 'Continue'}</button></>}>
      <label className="label" htmlFor="bvn">Bank Verification Number</label>
      <input id="bvn" className="field mono big-digits" inputMode="numeric" autoComplete="off" maxLength={11} autoFocus placeholder="22100000000" value={bvn}
        onChange={e => { setProblem(null); setBvn(e.target.value.replace(/\D/g, '').slice(0, 11)) }} onKeyDown={e => { if (e.key === 'Enter') lookUp() }} />
      <p className="small">{bvn.length} of 11 digits</p>
      {stage === 'finding' && <Working steps={[{ at: 0, text: 'Finding your BVN record…' }, { at: 8000, text: 'Still looking. The bank’s records can be slow.' }]} />}
      {stage === 'sending' && rec && <Working steps={[{ at: 0, text: `Sending a code by SMS to ${rec.phone}…` }, { at: 8000, text: 'Still sending. Text messages can take up to a minute.' }]} />}
      {problem && <p className="err" role="alert">{problem}</p>}
    </Sheet>
  )
}
