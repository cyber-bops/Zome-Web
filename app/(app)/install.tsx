'use client'

import { useEffect, useState } from 'react'

// A quiet card asking to put Zome on the home screen. Android (Chrome) gets
// an Install button that opens the phone's own prompt; iPhone (Safari) has no
// such prompt, so it gets the two taps to make. Hidden once installed, and
// for 30 days after "Not now".

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

const KEY = 'zome-install-dismissed'
const QUIET_DAYS = 30

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(KEY) || 0)
    return at > 0 && Date.now() - at < QUIET_DAYS * 864e5
  } catch {
    return false
  }
}

export function InstallPrompt() {
  const [android, setAndroid] = useState<InstallEvent | null>(null)
  const [iphone, setIphone] = useState(false)
  const [hidden, setHidden] = useState(true)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    if (standalone || dismissedRecently()) return
    const ua = navigator.userAgent
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    const safari = ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)
    if (safari) { setIphone(true); setHidden(false) }
    const onPrompt = (e: Event) => { e.preventDefault(); setAndroid(e as InstallEvent); setHidden(false) }
    const onInstalled = () => setHidden(true)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (hidden || (!android && !iphone)) return null

  const later = () => {
    try { localStorage.setItem(KEY, String(Date.now())) } catch { /* private mode: just hide */ }
    setHidden(true)
  }
  const install = async () => {
    if (!android) return
    await android.prompt()
    const { outcome } = await android.userChoice
    if (outcome === 'accepted') setHidden(true)
    setAndroid(null)
  }

  return (
    <aside className="install" aria-label="Install Zome">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" width={40} height={40} />
      <div className="install-words">
        <b>Put Zome on your home screen</b>
        {android
          ? <span>Opens like an app, full screen, in one tap.</span>
          : <span>Tap <ShareIcon /> Share, then <b>Add to Home Screen</b>.</span>}
      </div>
      <div className="install-actions">
        {android && <button type="button" className="btn small-btn" onClick={install}>Install</button>}
        <button type="button" className="install-later" onClick={later}>Not now</button>
      </div>
    </aside>
  )
}

function ShareIcon() {
  return (
    <svg className="share-ic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-label="the Share button">
      <path d="M12 3v12M8 7l4-4 4 4" /><path d="M6 11v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-8" />
    </svg>
  )
}
