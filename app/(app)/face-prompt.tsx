'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { call } from '@/lib/client'
import { FaceCancelled, registerFacePrompt } from '@/lib/face-prompt'
import { LiveSelfie, type Answer, type Challenge, SELFIE_CONSENT } from './live-selfie'
import { Sheet } from './sheet'

// The face check before risky actions (ADR-0066), in the centre of the
// screen: the same live selfie as set-up. Passing it lets the action that
// asked go on; closing it turns that action down.
export function FacePrompt() {
  const [message, setMessage] = useState<string | null>(null)
  const settle = useRef<{ resolve: () => void; reject: (e: Error) => void } | null>(null)

  useEffect(() => {
    registerFacePrompt(m => new Promise<void>((resolve, reject) => {
      settle.current?.reject(new FaceCancelled())
      settle.current = { resolve, reject }
      setMessage(m)
    }))
    return () => registerFacePrompt(null)
  }, [])

  const start = useCallback(() => call<Challenge>('me/selfie/challenge', 'POST', { consent: SELFIE_CONSENT }), [])
  const submit = useCallback(async (a: Answer) => { await call('me/selfie', 'POST', a) }, [])
  const close = useCallback(() => { settle.current?.reject(new FaceCancelled()); settle.current = null; setMessage(null) }, [])
  const done = useCallback(() => { settle.current?.resolve(); settle.current = null; setMessage(null) }, [])

  if (message === null) return null
  return (
    <Sheet eyebrow="Just checking it’s you" title="Take a quick selfie" lede={message} onClose={close} centred>
      <LiveSelfie start={start} submit={submit} onDone={done} />
    </Sheet>
  )
}
