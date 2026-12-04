'use client'

import { useEffect, useState } from 'react'

// A quiet line asking to put Zome on the home screen. Android, and Chrome or
// Edge on a computer, get an Install button that opens the phone's own prompt; an iPhone has no such
// prompt in any browser, so it gets the two taps to make. Hidden once installed, and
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
  const [phone, setPhone] = useState(true)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    if (standalone || dismissedRecently()) return
    const ua = navigator.userAgent
    setPhone(/Android|iPhone|iPad|iPod|Mobile/.test(ua) || navigator.maxTouchPoints > 1)
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    // Every browser on an iPhone can add Zome to the home screen from its
    // Share button (Safari always; Chrome, Edge and Firefox since iOS 16.4).
    if (ios) { setIphone(true); setHidden(false) }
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
      {android
        ? <><span>{phone ? 'Get the Zome app on your home screen.' : 'Install Zome on this computer.'}</span><button type="button" className="install-go" onClick={install}>Install</button></>
        : <span>Get the app: tap <ShareIcon />, then Add to Home Screen.</span>}
      <button type="button" className="install-x" onClick={later} aria-label="Not now">×</button>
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
