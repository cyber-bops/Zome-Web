'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { call, Refused } from '@/lib/client'
import { forget } from '@/lib/remembered'
import { Sheet } from '../sheet'

// Delete account (ADR-0068). The server decides what happens: an account that
// never used Care Purse is deleted in full; one with Care Purse records is
// closed, its money records kept as the law requires and everything else
// erased. Anything still settling, or money still held, refuses with a
// message that says what to do first. A fresh selfie may be asked for.
export function DeleteAccount() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className="row">
        <div className="grow"><b>Close account</b><span className="sub">Permanently close your Zome account.</span></div>
        <button type="button" className="btn danger small" onClick={() => setOpen(true)}>Close account</button>
      </div>
      {open && <DeleteSheet onClose={() => setOpen(false)} />}
    </>
  )
}

function DeleteSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const go = async () => {
    if (busy) return
    setBusy(true); setProblem(null)
    try {
      await call('me', 'DELETE')
      forget()
      router.replace('/sign-in')
      router.refresh()
    } catch (e) {
      setProblem(e instanceof Refused ? e.message : 'That didn’t work this time. Please try again.')
      setBusy(false)
    }
  }

  return (
    <Sheet eyebrow="Close account" title="Are you sure you want to close your account?" onClose={onClose}
      foot={<><button type="button" className="btn" onClick={onClose}>Keep account</button>
        <button type="button" className="btn danger soft" disabled={busy} onClick={go}>{busy ? 'Closing…' : 'Close account now'}</button></>}>
      <div className="small" style={{ display: 'grid', gap: 12 }}>
        <p>Closing your account is permanent and can’t be undone.</p>
        <p>You will no longer be able to sign in to Zome, and you may run into issues if you try to open another Zome account.</p>
        <p>In line with the law and our regulatory obligations, we will keep certain personal data (your identity checks) and your transaction records for as long as we are required to.</p>
        <p>All other personal data, including your health information, will be deleted, or anonymised where it can’t be deleted.</p>
      </div>
      {problem && <p className="err" role="alert">{problem}</p>}
    </Sheet>
  )
}
