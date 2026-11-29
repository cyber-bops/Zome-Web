'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { call, Refused } from '@/lib/client'
import { PinSheet } from '../pin'
import { Sheet } from '../sheet'

// Security settings in You: the password and the Care Purse PIN (change it,
// set it, or reset a forgotten one with a code sent by email). Each change is
// also mailed to the
// person by Zome Security (ADR-0059), so a change they didn't make doesn't go
// unnoticed.

const words = (e: unknown) => e instanceof Refused ? e.message : 'That didn’t work this time. Please try again.'

export function Security({ pin }: { pin: { set: boolean } | null }) {
  const [open, setOpen] = useState<null | 'password' | 'pin-change' | 'pin-set' | 'pin-forgot'>(null)
  const [toast, setToast] = useState<string | null>(null)
  const done = (t: string) => { setOpen(null); setToast(t); setTimeout(() => setToast(null), 3200) }
  const close = () => setOpen(null)

  return (
    <>
      <section className="sheet-paper">
        <h2>Password</h2>
        <div className="row">
          <span className="grow"><span>Sign-in password</span><span className="small sub">Sign in with your email and a password, or with an email code.</span></span>
          <button type="button" className="btn soft" onClick={() => setOpen('password')}>Change password</button>
        </div>
      </section>

      {pin && (
        <section className="sheet-paper">
          <h2>Care Purse PIN</h2>
          <div className="row">
            <span className="grow"><span>Payment PIN</span><span className="small sub">Your 4-digit PIN approves every payment from Care Purse.</span></span>
            {pin.set
              ? <button type="button" className="btn soft" onClick={() => setOpen('pin-change')}>Change PIN</button>
              : <button type="button" className="btn" onClick={() => setOpen('pin-set')}>Set a PIN</button>}
          </div>
          {pin.set && (
            <div className="row">
              <span className="grow"><span>Forgot your PIN?</span><span className="small sub">We’ll email you a code to choose a new one.</span></span>
              <button type="button" className="btn soft" onClick={() => setOpen('pin-forgot')}>Reset PIN</button>
            </div>
          )}
        </section>
      )}

      {open === 'password' && <PasswordSheet onClose={close} onDone={done} />}
      {open === 'pin-change' && <PinChange onClose={close} onDone={done} />}
      {open === 'pin-set' && <PinSet onClose={close} onDone={done} />}
      {open === 'pin-forgot' && <PinForgot onClose={close} onDone={done} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  )
}

function PasswordSheet({ onClose, onDone }: { onClose: () => void; onDone: (t: string) => void }) {
  const router = useRouter()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const save = async () => {
    if (next.length < 8) { setProblem('Use at least 8 characters for your password.'); return }
    if (next !== again) { setProblem('The two new passwords don’t match.'); return }
    setBusy(true); setProblem(null)
    try {
      await call('auth/password', 'POST', { password: next, current_password: current })
      router.refresh()
      onDone('Password saved. Other browsers were signed out.')
    } catch (e) { setProblem(words(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet eyebrow="Password" title="Change your password" lede="Saving it signs out every other browser." onClose={onClose}
      foot={<><button type="button" className="btn soft" onClick={onClose}>Cancel</button><button type="button" className="btn" disabled={busy || !next || !again} onClick={save}>{busy ? 'Saving…' : 'Save password'}</button></>}>
      <div className="field-row">
        <label className="label" htmlFor="pw-current">Current password</label>
        <input id="pw-current" className="field" type="password" autoComplete="current-password" value={current} onChange={e => { setProblem(null); setCurrent(e.target.value) }} />
        <p className="small">Leave this empty if you’ve never had one, or you signed in with a code in the last 10 minutes.</p>
      </div>
      <div className="field-row">
        <label className="label" htmlFor="pw-new">New password</label>
        <input id="pw-new" className="field" type="password" autoComplete="new-password" minLength={8} value={next} onChange={e => { setProblem(null); setNext(e.target.value) }} />
      </div>
      <div className="field-row">
        <label className="label" htmlFor="pw-again">New password again</label>
        <input id="pw-again" className="field" type="password" autoComplete="new-password" value={again} onChange={e => { setProblem(null); setAgain(e.target.value) }}
          onKeyDown={e => { if (e.key === 'Enter') save() }} />
      </div>
      {problem && <p className="err" role="alert">{problem}</p>}
    </Sheet>
  )
}

// Each step is checked as soon as it's typed: the current PIN or the
// emailed code by the server, a weak or repeated new PIN here. Each step's
// keypad is its own (key), so the digits of one step never carry into the
// next.

/** What's wrong with a new PIN, said before the server is asked: as the
 * server's own rule (vault checkStrength), not all one digit, not a run. */
function weakPin(p: string, current?: string): string | null {
  if (current && p === current) return 'That’s your current PIN. Choose a different one.'
  const d = [...p].map(Number)
  const steps = d.slice(1).map((x, i) => x - d[i])
  if (steps.every(x => x === 0)) return 'Four of the same digit is easy to guess. Choose another.'
  if (steps.every(x => x === 1) || steps.every(x => x === -1)) return 'A run like 1234 is easy to guess. Choose another.'
  return null
}

/** Change the PIN: the current one (checked at once, and the selfie then if
 * this is a new device), then the new one twice. */
function PinChange({ onClose, onDone }: { onClose: () => void; onDone: (t: string) => void }) {
  const [step, setStep] = useState<'current' | 'new' | 'again'>('current')
  const [current, setCurrent] = useState('')
  const [first, setFirst] = useState('')
  const [note, setNote] = useState<string | null>(null)
  if (step === 'current') return <PinSheet key="current" eyebrow="Change PIN" title="Enter your current PIN" onClose={onClose}
    onPin={async p => {
      try { await call('vault/pin/check', 'POST', { pin: p }) } catch (e) { return words(e) }
      setCurrent(p); setNote(null); setStep('new'); return null
    }} />
  if (step === 'new') return <PinSheet key={`new-${note ?? ''}`} eyebrow="Change PIN" title="Choose a new PIN" lede={note ?? 'Avoid four of the same digit, or a run like 1234.'} onClose={onClose}
    onPin={async p => {
      const weak = weakPin(p, current)
      if (weak) return weak
      setFirst(p); setNote(null); setStep('again'); return null
    }} />
  return <PinSheet key="again" eyebrow="Change PIN" title="Enter the new PIN again" busyWord="Saving…" onClose={onClose}
    onPin={async p => {
      if (p !== first) { setNote('Those two PINs were different. Choose your new PIN again.'); setStep('new'); return null }
      try { await call('vault/pin/change', 'POST', { pin: current, new_pin: p }); onDone('PIN changed'); return null }
      catch (e) { return words(e) }
    }} />
}

/** Set the first PIN. */
function PinSet({ onClose, onDone }: { onClose: () => void; onDone: (t: string) => void }) {
  const [step, setStep] = useState<'new' | 'again'>('new')
  const [first, setFirst] = useState('')
  const [note, setNote] = useState<string | null>(null)
  if (step === 'new') return <PinSheet key={`new-${note ?? ''}`} eyebrow="Payment PIN" title="Choose a PIN" lede={note ?? 'Only you can approve a payment, with your 4-digit PIN.'} onClose={onClose}
    onPin={async p => {
      const weak = weakPin(p)
      if (weak) return weak
      setFirst(p); setNote(null); setStep('again'); return null
    }} />
  return <PinSheet key="again" eyebrow="Payment PIN" title="Enter it again" busyWord="Saving…" onClose={onClose}
    onPin={async p => {
      if (p !== first) { setNote('Those two PINs were different. Choose it again.'); setStep('new'); return null }
      try { await call('vault/pin', 'POST', { pin: p }); onDone('PIN set'); return null }
      catch (e) { return words(e) }
    }} />
}

/** A forgotten PIN: a code by email (checked at once), the selfie, then a
 * new PIN twice. */
function PinForgot({ onClose, onDone }: { onClose: () => void; onDone: (t: string) => void }) {
  const [step, setStep] = useState<'ask' | 'code' | 'new' | 'again'>('ask')
  const [code, setCode] = useState('')
  const [first, setFirst] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const send = async () => {
    setBusy(true); setNote(null)
    try { await call('vault/pin/reset/start', 'POST', {}); setCode(''); setStep('code') }
    catch (e) { setNote(words(e)) } finally { setBusy(false) }
  }
  // The code, then the selfie (the server asks for it here), before the PIN.
  const check = async () => {
    if (code.length !== 6 || busy) return
    setBusy(true); setNote(null)
    try { await call('vault/pin/reset/check', 'POST', { code }); setStep('new') }
    catch (e) { setNote(words(e)) } finally { setBusy(false) }
  }
  if (step === 'ask') return (
    <Sheet eyebrow="Reset PIN" title="Reset your PIN" lede="We’ll email you a code. Then a quick selfie, to make sure it’s you, and you choose a new PIN." onClose={onClose}
      foot={<><button type="button" className="btn soft" onClick={onClose}>Cancel</button><button type="button" className="btn" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Email me a code'}</button></>}>
      {note && <p className="err" role="alert">{note}</p>}
    </Sheet>
  )
  if (step === 'code') return (
    <Sheet eyebrow="Reset PIN" title="Enter the code" lede="We sent a 6-digit code to your email. It works for 10 minutes." onClose={onClose}
      foot={<><button type="button" className="btn soft" disabled={busy} onClick={send}>Send again</button><button type="button" className="btn" disabled={busy || code.length !== 6} onClick={check}>{busy ? 'Checking…' : 'Continue'}</button></>}>
      <label className="label" htmlFor="pin-reset-code">Code</label>
      <input id="pin-reset-code" className="field mono big-digits" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code}
        onChange={e => { setNote(null); setCode(e.target.value.replace(/\D/g, '').slice(0, 6)) }}
        onKeyDown={e => { if (e.key === 'Enter') check() }} />
      {note && <p className="err" role="alert">{note}</p>}
    </Sheet>
  )
  if (step === 'new') return <PinSheet key={`new-${note ?? ''}`} eyebrow="Reset PIN" title="Choose a new PIN" lede={note ?? 'Avoid four of the same digit, or a run like 1234.'} onClose={onClose}
    onPin={async p => {
      const weak = weakPin(p)
      if (weak) return weak
      setFirst(p); setNote(null); setStep('again'); return null
    }} />
  return <PinSheet key="again" eyebrow="Reset PIN" title="Enter the new PIN again" busyWord="Saving…" onClose={onClose}
    onPin={async p => {
      if (p !== first) { setNote('Those two PINs were different. Choose your new PIN again.'); setStep('new'); return null }
      try { await call('vault/pin/reset', 'POST', { code, new_pin: p }); onDone('PIN reset'); return null }
      catch (e) {
        const w = words(e)
        if (e instanceof Refused && /code/i.test(w)) { setNote(w); setStep('code'); return null }
        return w
      }
    }} />
}
