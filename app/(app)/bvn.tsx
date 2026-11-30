'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { call, Refused } from '@/lib/client'
import { Sheet } from './sheet'
import { OutcomeSheet } from './outcome'
import { NinSheet, unreachable } from './setup'
import { Working } from './working'
import { LiveSelfie, SELFIE_CONSENT, type Answer, type Challenge } from './live-selfie'

// Adding a BVN (owner, 30 November 2026), after the NIN: the eleven digits.
// A BVN with the same birthday and name as the person's NIN (proven with
// their selfie) is added at once. Any other needs a live selfie matched to
// the photo on the BVN's record, which also does the selfie step. No SMS.
// Nothing from the record is shown before it's proven.

type Rec = { confirmation?: string; added?: boolean; full_name?: string }
const words = (e: unknown) => !(e instanceof Refused) ? 'That didn’t work this time. Please try again.'
  // The API answers a bare 404 when identity checks are switched off.
  : e.status === 404 ? 'Adding a BVN isn’t available right now. Try again later.' : e.message

export function BvnSheet({ onClose, onDone }: { onClose: () => void; onDone?: (t: string) => void }) {
  const router = useRouter()
  const [bvn, setBvn] = useState('')
  const [rec, setRec] = useState<Rec | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [name, setName] = useState('') // the name on the record, once the face matched
  const [done, setDone] = useState(false)
  const [down, setDown] = useState<string | null>(null)
  const [bySelfie, setBySelfie] = useState(false)
  const [ninFirst, setNinFirst] = useState(false)
  const [addNin, setAddNin] = useState(false)

  const lookUp = async () => {
    if (bvn.length !== 11) { setProblem('Enter all 11 digits.'); return }
    setBusy(true); setProblem(null)
    try {
      const r = await call<Rec>('me/bvn', 'POST', { bvn })
      // The same person as the NIN: added already, no selfie.
      if (r.added) { setName(r.full_name ?? ''); router.refresh(); setDone(true) } else setRec(r)
    } catch (e) {
      if (e instanceof Refused && e.type === 'NINFirst') setNinFirst(true)
      else if (unreachable(e)) setDown(words(e)); else setProblem(words(e))
    }
    finally { setBusy(false) }
  }
  // The selfie for this BVN: refusals pass through whole, so the selfie can
  // tell them apart; an expired lookup goes back to the number.
  const plain = (e: unknown) => e instanceof Refused && e.status !== 404 ? e : new Error(words(e))
  const start = useCallback(() => call<Challenge>('me/bvn/selfie/challenge', 'POST', { confirmation: rec?.confirmation, consent: SELFIE_CONSENT })
    .catch(e => { if (e instanceof Refused && e.type === 'ConfirmationExpired') setRec(null); throw plain(e) }), [rec])
  const submit = useCallback(async (a: Answer) => {
    const r = await call<{ full_name?: string }>('me/bvn/confirm', 'POST', { confirmation: rec?.confirmation, ...a }).catch(e => { throw plain(e) })
    setName(r.full_name ?? ''); setBySelfie(true)
  }, [rec])

  if (addNin) return <NinSheet onClose={onClose} onDone={onDone ?? (() => {})} />
  if (ninFirst) return <OutcomeSheet kind="problem" eyebrow="Add your BVN" title="Add your NIN first"
    text="Your BVN comes after your NIN. We check it against your NIN, so it only takes a moment."
    onClose={onClose} primary={{ label: 'Add NIN', onClick: () => setAddNin(true) }} secondary={{ label: 'Later', onClick: onClose }} />
  if (down) return <OutcomeSheet kind="problem" eyebrow="Add your BVN" title="We can’t reach the ID service" text={down}
    onClose={onClose} primary={{ label: 'Try again', onClick: () => { setDown(null); lookUp() } }} secondary={{ label: 'Close', onClick: onClose }} />
  if (done) return <OutcomeSheet kind="done" eyebrow="Set up" title="BVN added"
    text={`${name ? `Confirmed for ${name}. ` : ''}${bySelfie ? 'Your selfie is done too. ' : ''}You can now hold more in Care Purse and pay any bank account.`}
    onClose={onClose} primary={{ label: 'Done', onClick: onClose }} />
  if (rec) return (
    <Sheet eyebrow="Add your BVN" title="Take a selfie" lede="To confirm this BVN is yours, we’ll match a selfie to the photo on its record." onClose={onClose} centred>
      <LiveSelfie start={start} submit={submit} onDone={() => { router.refresh(); setDone(true) }} />
    </Sheet>
  )
  return (
    <Sheet eyebrow="Set up" title="Add your BVN" lede="We check it against your NIN. Can’t remember your BVN? Dial *565*0# from the phone number your bank has." onClose={onClose}
      foot={<><button type="button" className="btn soft" onClick={onClose}>Cancel</button><button type="button" className="btn" disabled={busy || bvn.length !== 11} onClick={lookUp}>{busy ? 'Checking…' : 'Continue'}</button></>}>
      <label className="label" htmlFor="bvn">Bank Verification Number</label>
      <input id="bvn" className="field mono big-digits" inputMode="numeric" autoComplete="off" maxLength={11} autoFocus placeholder="22100000000" value={bvn}
        onChange={e => { setProblem(null); setBvn(e.target.value.replace(/\D/g, '').slice(0, 11)) }} onKeyDown={e => { if (e.key === 'Enter') lookUp() }} />
      <p className="small">{bvn.length} of 11 digits</p>
      {busy && <Working steps={[{ at: 0, text: 'Checking your BVN against your NIN…' }, { at: 8000, text: 'Still looking. The bank’s records can be slow.' }]} />}
      {problem && <p className="err" role="alert">{problem}</p>}
    </Sheet>
  )
}
